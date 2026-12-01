"""Starting and stopping what LIRES needs: Ollama (and the AI model), the interface build (source only) and the backend."""
from __future__ import annotations

import json
import logging
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable

from . import paths
from .firstrun import read_env, server_env

ROOT = paths.ROOT
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
log = logging.getLogger("lires.desktop")
# Ollama sends nothing while it verifies a finished download (about 4.9 GB): allow a long quiet read
PULL_READ_TIMEOUT = 300

WINDOWS = os.name == "nt"
NO_WINDOW = 0x08000000 if WINDOWS else 0          # CREATE_NO_WINDOW: no console pops up for child processes
NEW_GROUP = 0x00000200 if WINDOWS else 0          # CREATE_NEW_PROCESS_GROUP

def backend_python() -> str:
    """The backend's virtual-environment Python (python.exe, not pythonw, so its output reaches the log)."""
    for rel in ((".venv", "Scripts", "python.exe"), (".venv", "bin", "python"), ("venv", "Scripts", "python.exe"),
                ("venv", "bin", "python")):
        p = BACKEND.joinpath(*rel)
        if p.exists():
            return str(p)
    exe = Path(sys.executable)
    if exe.name.lower() == "pythonw.exe" and (exe.parent / "python.exe").exists():
        return str(exe.parent / "python.exe")
    return sys.executable


def serve_command(port: int) -> list[str]:
    """The backend child process: the installed LIRES.exe itself, or launcher.py in the backend's Python."""
    if paths.is_frozen():
        return [sys.executable, "--serve", "--port", str(port)]
    return [backend_python(), str(ROOT / "desktop" / "launcher.py"), "--serve", "--port", str(port)]


def http_json(url: str, timeout: float = 2.0):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return json.loads(r.read().decode() or "null")
    except (urllib.error.URLError, OSError, ValueError):
        return None


def find_ollama() -> str | None:
    exe = shutil.which("ollama")
    if exe:
        return exe
    if WINDOWS:  # the Ollama installer puts it here and may not add it to PATH for this session
        candidates = []
        if os.getenv("LOCALAPPDATA"):
            candidates.append(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "Ollama" / "ollama.exe")
        if os.getenv("ProgramFiles"):
            candidates.append(Path(os.environ["ProgramFiles"]) / "Ollama" / "ollama.exe")
        for p in candidates:
            if p.exists():
                return str(p)
    return None


def kill_tree(proc: subprocess.Popen | None, name: str) -> None:
    """Stop a process and everything it started (Ollama and the backend both start helper processes)."""
    if proc is None or proc.poll() is not None:
        return
    log.info("stopping %s (pid %s)", name, proc.pid)
    try:
        if WINDOWS:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True,
                           creationflags=NO_WINDOW, timeout=20)
        else:
            os.killpg(proc.pid, signal.SIGTERM)
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
        proc.wait(timeout=10)
    except Exception as e:  # never let shutdown fail half-way
        log.warning("could not stop %s cleanly: %s", name, e)


# ------------------------------------------------------------------------------------------------------------- services
class Services:
    def __init__(self, status=lambda msg: None):
        self.env = read_env()
        self.port = int(self.env.get("LIRES_PORT") or os.getenv("LIRES_PORT") or 5000)
        self.url = f"http://localhost:{self.port}"
        self.ollama_url = (self.env.get("OLLAMA_URL") or "http://localhost:11434").rstrip("/")
        self.stop_ollama = (self.env.get("DESKTOP_STOP_OLLAMA") or "always").lower()
        self.model = (self.env.get("OLLAMA_MODEL") or os.getenv("OLLAMA_MODEL") or "llama3.1:8b").strip()
        self.ollama_ready = False
        self._pull = None  # the open model-download stream (closed by stop_all)
        self.status = status
        self.backend: subprocess.Popen | None = None
        self.ollama: subprocess.Popen | None = None
        self.ollama_was_running = False
        self.reused_backend = False
        self._stopped = False
        self._lock = threading.Lock()

    def _spawn(self, args: list[str], cwd: Path, logname: str, env: dict | None = None) -> subprocess.Popen:
        if self._stopped:  # the window was closed while LIRES was still starting
            raise RuntimeError("Start-up cancelled")
        paths.logs_dir().mkdir(parents=True, exist_ok=True)
        out = open(paths.logs_dir() / logname, "a", encoding="utf-8", errors="replace")
        out.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} {' '.join(args)}\n")
        out.flush()
        return subprocess.Popen(args, cwd=str(cwd), env=env, stdout=out, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, creationflags=NO_WINDOW | NEW_GROUP,
                                start_new_session=not WINDOWS)

    # 1. Ollama
    def start_ollama(self) -> str:
        if http_json(self.ollama_url + "/api/tags") is not None:
            self.ollama_was_running = True
            self.ollama_ready = True
            log.info("Ollama already running at %s", self.ollama_url)
            return "AI model server already running"
        exe = find_ollama()
        if not exe:
            log.info("Ollama not installed; the rule-based backup will score CVs")
            return "Ollama not installed: CVs will be scored by the rule-based backup"
        self.status("Starting the AI model server (Ollama)…")
        env = dict(os.environ)
        host = self.ollama_url.split("://", 1)[-1]
        env.setdefault("OLLAMA_HOST", host)
        self.ollama = self._spawn([exe, "serve"], ROOT, "ollama.log", env)
        for _ in range(60):
            if self._stopped:
                kill_tree(self.ollama, "Ollama")
                raise RuntimeError("Start-up cancelled")
            if http_json(self.ollama_url + "/api/tags") is not None:
                log.info("Ollama started (pid %s)", self.ollama.pid)
                self.ollama_ready = True
                return "AI model server started"
            if self.ollama.poll() is not None:
                break
            time.sleep(0.5)
        log.warning("Ollama did not start; see logs/ollama.log")
        return "Ollama could not start: CVs will be scored by the rule-based backup"

    # 1b. AI model
    WARN_NO_AI = "AI server not available: CVs will be scored by the rule-based backup"
    WARN_FAILED = "AI model could not be downloaded: CVs will be scored by the rule-based backup"
    WARN_BACKGROUND = "AI model still downloading: CVs use the rule-based backup until it finishes"

    def model_present(self) -> bool:
        tags = http_json(self.ollama_url + "/api/tags", timeout=5)
        names = {m.get("name", "") for m in (tags or {}).get("models", []) if isinstance(m, dict)}
        return self.model in names or (":" not in self.model and f"{self.model}:latest" in names)

    def ensure_model(self, on_progress: Callable[[int | None, str], None],
                     skip: threading.Event) -> tuple[str, str]:
        """Make sure the AI model is downloaded. Returns (state, text) with state "done" or "warn"."""
        if not self.ollama_ready or self._stopped:
            return "warn", self.WARN_NO_AI
        if self.model_present():
            return "done", "AI model ready"
        self.status(f"Downloading the AI model ({self.model})…")
        log.info("pulling %s", self.model)
        req = urllib.request.Request(self.ollama_url + "/api/pull", method="POST",
                                     data=json.dumps({"model": self.model, "stream": True}).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            resp = urllib.request.urlopen(req, timeout=PULL_READ_TIMEOUT)
        except (urllib.error.URLError, OSError) as e:
            log.warning("model pull failed to start: %s", e)
            return "warn", self.WARN_FAILED
        self._pull = resp
        lines = iter(resp)
        try:
            for raw in lines:
                if self._stopped:  # LIRES is closing
                    return "warn", self.WARN_FAILED
                try:
                    msg = json.loads(raw.decode("utf-8", "replace") or "{}")
                except ValueError:
                    continue
                if msg.get("error"):
                    log.warning("model pull error: %s", msg["error"])
                    return "warn", self.WARN_FAILED
                if msg.get("status") == "success":
                    log.info("model %s downloaded", self.model)
                    return "done", "AI model downloaded"
                total, done = msg.get("total"), msg.get("completed")
                if total and done is not None:
                    pct = int(done * 100 // total)
                    on_progress(pct, f"Downloading the AI model… {pct}% of {total / 1e9:.1f} GB")
                else:
                    on_progress(None, str(msg.get("status") or "Preparing the AI model…"))
                if skip.is_set():
                    threading.Thread(target=self._finish_pull, args=(resp, lines), daemon=True).start()
                    resp = None
                    return "warn", self.WARN_BACKGROUND
        except Exception as e:  # noqa: BLE001 — connection lost, or stop_all closed the stream from another thread
            log.warning("model pull interrupted: %s", e)
        finally:
            if resp is not None:
                resp.close()
        return "warn", self.WARN_FAILED

    def _abort_pull(self) -> None:
        """Unblock a model-download read in another thread (closing alone does not wake a blocked socket read)."""
        resp, self._pull = self._pull, None
        if resp is None:
            return
        try:
            resp.fp.raw._sock.shutdown(socket.SHUT_RDWR)
        except Exception:  # noqa: BLE001 — already closed, or a different response object
            pass
        try:
            resp.close()
        except Exception:  # noqa: BLE001
            pass

    @staticmethod
    def _finish_pull(resp, lines) -> None:
        """Keep reading the pull stream after "Continue without waiting" so Ollama finishes the download."""
        try:
            for raw in lines:
                if b'"success"' in raw:
                    log.info("background model download finished")
        except Exception as e:  # noqa: BLE001 — stop_all closed the stream, or the connection was lost
            log.warning("background model download stopped: %s", e)
        finally:
            resp.close()

    # 2. interface
    def frontend_needs_build(self) -> bool:
        index = FRONTEND / "dist" / "index.html"
        if not index.exists():
            return True
        built = index.stat().st_mtime
        watched = [FRONTEND / "src", FRONTEND / "index.html", FRONTEND / "package.json",
                   FRONTEND / "tailwind.config.js", FRONTEND / "vite.config.ts"]
        for w in watched:
            if w.is_file() and w.stat().st_mtime > built:
                return True
            if w.is_dir():
                for f in w.rglob("*"):
                    if f.is_file() and f.stat().st_mtime > built:
                        return True
        return False

    def ensure_frontend(self) -> None:
        if paths.is_frozen():  # the installed app ships a built interface
            return
        if not self.frontend_needs_build():
            return
        npm = shutil.which("npm")
        if not npm:
            if (FRONTEND / "dist" / "index.html").exists():
                log.warning("interface sources changed but npm is not installed; using the existing build")
                return
            raise RuntimeError("The interface has not been built and Node.js (npm) is not installed.\n"
                               "Install Node.js 20+ from nodejs.org, then start LIRES again.")
        if not (FRONTEND / "node_modules").exists():
            self.status("Installing interface packages (first run only)…")
            self._run_step([npm, "install"], "npm install")
        self.status("Building the interface (only after changes)…")
        self._run_step([npm, "run", "build"], "npm run build")

    def _run_step(self, args: list[str], name: str) -> None:
        with open(paths.logs_dir() / "frontend-build.log", "a", encoding="utf-8", errors="replace") as out:
            out.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} {name}\n")
            out.flush()
            r = subprocess.run(args, cwd=str(FRONTEND), stdout=out, stderr=subprocess.STDOUT,
                               stdin=subprocess.DEVNULL, creationflags=NO_WINDOW)
        if r.returncode != 0:
            raise RuntimeError(f"'{name}' failed. Details: {paths.logs_dir() / 'frontend-build.log'}")

    # 3. backend
    def health(self):
        h = http_json(self.url + "/api/health")
        return h if isinstance(h, dict) and h.get("service") == "LIRES API" else None

    def start_backend(self) -> None:
        if self.health():
            self.reused_backend = True  # a LIRES backend is already running: use it, and leave it running
            log.info("LIRES backend already running on port %s; reusing it", self.port)
            return
        if http_json(self.url, timeout=1) is not None or self._port_busy():
            raise RuntimeError(f"Port {self.port} is used by another program.\n"
                               f"Close it, or set LIRES_PORT to a free port in {paths.env_file()}.")
        if not paths.env_file().exists():
            log.warning("%s not found; using defaults (local SQLite database)", paths.env_file())
        self.status("Starting LIRES…")
        cwd = paths.data_dir() if paths.is_frozen() else BACKEND
        self.backend = self._spawn(serve_command(self.port), cwd, "backend.log", server_env(self.port))
        for _ in range(240):  # up to 2 minutes: the first start on Supabase creates the tables
            if self._stopped:  # closed during start-up: stop_all may have run before the backend existed
                kill_tree(self.backend, "backend")
                raise RuntimeError("Start-up cancelled")
            if self.health():
                log.info("backend ready (pid %s)", self.backend.pid)
                return
            if self.backend.poll() is not None:
                raise RuntimeError("LIRES could not start.\n" + self._log_tail("backend.log"))
            time.sleep(0.5)
        raise RuntimeError("LIRES did not respond within 2 minutes.\n" + self._log_tail("backend.log"))

    def _port_busy(self) -> bool:
        import socket
        with socket.socket() as s:
            s.settimeout(0.5)
            return s.connect_ex(("127.0.0.1", self.port)) == 0

    @staticmethod
    def _log_tail(name: str, lines: int = 12) -> str:
        try:
            text = (paths.logs_dir() / name).read_text(encoding="utf-8", errors="replace").splitlines()
            return "\n".join(text[-lines:]) + f"\n\n(full log: {paths.logs_dir() / name})"
        except OSError:
            return f"(see {paths.logs_dir() / name})"

    def start_all(self) -> str:
        log.info("starting LIRES from %s", ROOT)
        ai = self.start_ollama()
        self.ensure_frontend()
        self.start_backend()
        return ai

    # shutdown
    def stop_all(self) -> None:
        with self._lock:
            if self._stopped:
                return
            self._stopped = True
        log.info("shutting down")
        self._abort_pull()
        if not self.reused_backend:
            kill_tree(self.backend, "backend")
        if self.ollama is not None and self.stop_ollama in ("always", "started"):
            kill_tree(self.ollama, "Ollama")
        elif self.ollama_was_running and self.stop_ollama == "always":
            stop_running_ollama()
        log.info("stopped")


def stop_running_ollama() -> None:
    """Stop an Ollama that was already running before LIRES started (DESKTOP_STOP_OLLAMA=always)."""
    log.info("stopping the Ollama that was already running")
    try:
        if WINDOWS:
            for image in ("ollama app.exe", "ollama.exe"):
                subprocess.run(["taskkill", "/IM", image, "/T", "/F"], capture_output=True,
                               creationflags=NO_WINDOW, timeout=20)
        else:
            subprocess.run(["pkill", "-f", "ollama serve"], capture_output=True, timeout=20)
    except Exception as e:
        log.warning("could not stop Ollama: %s", e)
