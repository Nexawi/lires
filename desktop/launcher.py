"""LIRES desktop launcher.

One double-click starts everything LIRES needs and opens it in its own window:
  1. Ollama (the local AI model server), if it is installed and not already running
  2. the web interface, rebuilt only when its source files changed since the last build
  3. the backend (Flask), which also serves the interface at http://localhost:5000
Closing the window stops the backend and Ollama again.

Usage (normally through the desktop shortcut, see install_shortcut.ps1):
    pythonw desktop\\launcher.py               app window (pywebview; falls back to the browser)
    python  desktop\\launcher.py --no-window   start everything, stop on Ctrl+C (used by tests)

Settings, read from backend\\.env (all optional):
    LIRES_PORT=5000                   port for the backend and interface
    DESKTOP_STOP_OLLAMA=always        always | started | never
        always  = stop Ollama on close, even if it was already running (default)
        started = stop Ollama only if this launcher started it
        never   = leave Ollama running
Logs: desktop\\logs\\launcher.log and backend.log
"""
from __future__ import annotations

import argparse
import atexit
import json
import logging
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
LOGS = Path(__file__).resolve().parent / "logs"
WINDOWS = os.name == "nt"
NO_WINDOW = 0x08000000 if WINDOWS else 0          # CREATE_NO_WINDOW: no console pops up for child processes
NEW_GROUP = 0x00000200 if WINDOWS else 0          # CREATE_NEW_PROCESS_GROUP

LOGS.mkdir(exist_ok=True)
logging.basicConfig(filename=LOGS / "launcher.log", level=logging.INFO,
                    format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("lires.desktop")


# ---------------------------------------------------------------------------------------------------------------- setup
def read_env() -> dict[str, str]:
    """backend/.env as a dict (python-dotenv when available, otherwise a simple KEY=VALUE reader)."""
    path = BACKEND / ".env"
    if not path.exists():
        return {}
    try:
        from dotenv import dotenv_values
        return {k: v or "" for k, v in dotenv_values(path).items()}
    except ImportError:
        out = {}
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
        return out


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
        out = open(LOGS / logname, "a", encoding="utf-8", errors="replace")
        out.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} {' '.join(args)}\n")
        out.flush()
        return subprocess.Popen(args, cwd=str(cwd), env=env, stdout=out, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, creationflags=NO_WINDOW | NEW_GROUP,
                                start_new_session=not WINDOWS)

    # 1. Ollama
    def start_ollama(self) -> str:
        if http_json(self.ollama_url + "/api/tags") is not None:
            self.ollama_was_running = True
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
                return "AI model server started"
            if self.ollama.poll() is not None:
                break
            time.sleep(0.5)
        log.warning("Ollama did not start; see logs/ollama.log")
        return "Ollama could not start: CVs will be scored by the rule-based backup"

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
        with open(LOGS / "frontend-build.log", "a", encoding="utf-8", errors="replace") as out:
            out.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} {name}\n")
            out.flush()
            r = subprocess.run(args, cwd=str(FRONTEND), stdout=out, stderr=subprocess.STDOUT,
                               stdin=subprocess.DEVNULL, creationflags=NO_WINDOW)
        if r.returncode != 0:
            raise RuntimeError(f"'{name}' failed. Details: desktop\\logs\\frontend-build.log")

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
                               f"Close it, or set LIRES_PORT to a free port in backend\\.env.")
        if not (BACKEND / ".env").exists():
            log.warning("backend/.env not found; using defaults (local SQLite database)")
        self.status("Starting LIRES…")
        env = dict(os.environ)
        env["APP_BASE_URL"] = self.url  # links in emails must point at this app
        env["FLASK_DEBUG"] = "0"
        env["PYTHONUNBUFFERED"] = "1"
        self.backend = self._spawn([backend_python(), "-m", "flask", "--app", "wsgi", "run", "--host", "127.0.0.1",
                                    "--port", str(self.port), "--no-reload"], BACKEND, "backend.log", env)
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
            text = (LOGS / name).read_text(encoding="utf-8", errors="replace").splitlines()
            return "\n".join(text[-lines:]) + f"\n\n(full log: desktop\\logs\\{name})"
        except OSError:
            return f"(see desktop\\logs\\{name})"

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


# ------------------------------------------------------------------------------------------------------------------ UI
LOADING = """<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1220;
font-family:Segoe UI,Inter,Arial,sans-serif;color:#e2e8f0}
.box{text-align:center}.logo{width:72px;height:72px;border-radius:18px;background:#4f46e5;display:inline-flex;
align-items:center;justify-content:center;font-size:40px;font-weight:700;color:#fff;position:relative}
.dot{position:absolute;top:12px;right:12px;width:12px;height:12px;border-radius:50%;background:#34d399}
h1{font-size:28px;margin:18px 0 4px;letter-spacing:2px}.sub{color:#94a3b8;font-size:14px}
#s{margin-top:28px;font-size:15px;color:#a5b4fc;min-height:22px}
.bar{width:220px;height:4px;background:#1e293b;border-radius:2px;margin:14px auto 0;overflow:hidden}
.bar i{display:block;width:40%;height:100%;background:#6366f1;animation:m 1.2s infinite ease-in-out}
@keyframes m{0%{margin-left:-40%}100%{margin-left:100%}}
pre{white-space:pre-wrap;text-align:left;max-width:720px;background:#111827;padding:14px;border-radius:8px;
color:#fca5a5;font-size:12px}
</style></head><body><div class="box"><div class="logo">L<span class="dot"></span></div><h1>LIRES</h1>
<div class="sub">AI-assisted recruitment</div><div id="s">Starting…</div><div class="bar"><i></i></div></div>
</body></html>"""


def error_html(msg: str) -> str:
    from html import escape
    return LOADING.replace('<div id="s">Starting…</div><div class="bar"><i></i></div>',
                           '<div id="s" style="color:#fca5a5">LIRES could not start</div>'
                           f'<pre>{escape(msg)}</pre><div class="sub">Close this window, fix the problem and '
                           'start LIRES again.</div>')


def run_window(svc: Services) -> bool:
    """pywebview app window. Returns False when pywebview is not available (caller falls back)."""
    try:
        import webview
    except Exception as e:  # not installed, or its Windows dependency (pythonnet) failed to load
        log.warning("pywebview unavailable (%s); using the browser instead", e)
        return False
    webview.settings["ALLOW_DOWNLOADS"] = True                   # PDF / CSV exports
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    win = webview.create_window("LIRES", html=LOADING, width=1440, height=900, min_size=(1024, 700),
                                background_color="#0b1220")

    def say(msg: str):
        try:
            win.evaluate_js(f"document.getElementById('s').textContent = {json.dumps(msg)}")
        except Exception:
            pass

    def startup():
        svc.status = say
        try:
            svc.start_all()
            win.load_url(svc.url + "/login")
        except Exception as e:
            log.exception("start failed")
            svc.stop_all()
            win.load_html(error_html(str(e)))

    win.events.closed += svc.stop_all
    icon = Path(__file__).resolve().parent / "lires.ico"
    storage = Path(__file__).resolve().parent / ".webview"
    try:
        webview.start(startup, private_mode=False, storage_path=str(storage),
                      icon=str(icon) if icon.exists() else None)
    except Exception as e:
        log.warning("app window failed (%s); using the browser instead", e)
        return False
    return True


def run_fallback(svc: Services) -> None:
    """No pywebview: open the default browser and keep a small window; closing it stops LIRES."""
    try:
        ai = svc.start_all()
    except Exception as e:
        log.exception("start failed")
        svc.stop_all()
        _message("LIRES could not start", str(e))
        return
    webbrowser.open(svc.url + "/login")
    try:
        import tkinter as tk
    except Exception:
        _message("LIRES is running", f"LIRES is open in your browser at {svc.url}.\n\nPress OK to stop LIRES.")
        svc.stop_all()
        return
    root = tk.Tk()
    root.title("LIRES")
    root.geometry("380x170")
    root.resizable(False, False)
    icon = Path(__file__).resolve().parent / "lires.ico"
    if WINDOWS and icon.exists():
        try:
            root.iconbitmap(str(icon))
        except Exception:
            pass
    tk.Label(root, text="LIRES is running", font=("Segoe UI", 14, "bold")).pack(pady=(18, 4))
    tk.Label(root, text=f"{svc.url}\n{ai}", font=("Segoe UI", 9), fg="#475569").pack()
    bar = tk.Frame(root)
    bar.pack(pady=14)
    tk.Button(bar, text="Open LIRES", width=12, command=lambda: webbrowser.open(svc.url + "/login")).pack(side="left", padx=6)
    tk.Button(bar, text="Stop LIRES", width=12, command=root.destroy).pack(side="left", padx=6)
    root.protocol("WM_DELETE_WINDOW", root.destroy)
    root.mainloop()
    svc.stop_all()


def _message(title: str, text: str) -> None:
    if WINDOWS:
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, text, title, 0x40)
            return
        except Exception:
            pass
    print(f"{title}\n{text}")


def run_headless(svc: Services, exit_after: float | None) -> int:
    svc.status = lambda m: print(m, flush=True)
    try:
        print(svc.start_all(), flush=True)
    except Exception as e:
        svc.stop_all()
        print(f"LIRES could not start:\n{e}", file=sys.stderr, flush=True)
        return 1
    print(f"LIRES is running at {svc.url} (Ctrl+C to stop)", flush=True)
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    stop.wait(exit_after)
    svc.stop_all()
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Start LIRES as a desktop application")
    ap.add_argument("--no-window", action="store_true", help="start the services without a window; Ctrl+C stops them")
    ap.add_argument("--browser", action="store_true", help="use the web browser instead of the app window")
    ap.add_argument("--exit-after", type=float, default=None, help=argparse.SUPPRESS)  # tests
    a = ap.parse_args()
    svc = Services()
    atexit.register(svc.stop_all)  # also covers unexpected exits
    if a.no_window:
        return run_headless(svc, a.exit_after)
    if a.browser or not run_window(svc):
        run_fallback(svc)
    return 0


if __name__ == "__main__":
    sys.exit(main())
