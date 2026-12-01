import json
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from lires_desktop import services


class FakeOllama:
    """A scripted stand-in for the Ollama HTTP API (/api/tags and a streamed /api/pull)."""

    def __init__(self):
        self.models: list[str] = []
        self.pull_lines: list[dict] = []
        self.delay = 0.0
        self.drop_after: int | None = None
        self.pull_requests = 0
        self.read_to_end = threading.Event()
        fake = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.0"

            def log_message(self, *a):
                pass

            def do_GET(self):
                body = json.dumps({"models": [{"name": m} for m in fake.models]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                fake.pull_requests += 1
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.end_headers()
                try:
                    for i, line in enumerate(fake.pull_lines):
                        if fake.drop_after is not None and i >= fake.drop_after:
                            self.connection.shutdown(socket.SHUT_RDWR)
                            return
                        self.wfile.write((json.dumps(line) + "\n").encode())
                        self.wfile.flush()
                        time.sleep(fake.delay)
                    fake.read_to_end.set()
                except OSError:
                    pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()


@pytest.fixture
def ollama(tmp_path, monkeypatch):
    fake = FakeOllama()
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    (tmp_path / ".env").write_text(f"OLLAMA_URL={fake.url}\n")
    yield fake
    fake.close()


def _svc():
    svc = services.Services()
    svc.ollama_ready = True
    return svc


def _run(svc, skip_after_first=False):
    calls, skip = [], threading.Event()

    def progress(pct, text):
        calls.append((pct, text))
        if skip_after_first:
            skip.set()
    return svc.ensure_model(progress, skip), calls


def test_model_present_is_done(ollama):
    ollama.models = ["llama3.1:8b"]
    (state, text), _ = _run(_svc())
    assert (state, text) == ("done", "AI model ready")
    assert ollama.pull_requests == 0


def test_model_pull_reports_progress(ollama):
    ollama.pull_lines = [{"status": "pulling manifest"}, {"status": "pulling", "total": 1000, "completed": 250},
                         {"status": "pulling", "total": 1000, "completed": 1000}, {"status": "success"}]
    (state, _), calls = _run(_svc())
    pcts = [p for p, _ in calls]
    assert 25 in pcts and 100 in pcts
    assert state == "done"


def test_model_pull_error_is_warning(ollama):
    ollama.pull_lines = [{"error": "pull model manifest: file does not exist"}]
    (state, text), _ = _run(_svc())
    assert state == "warn" and "rule-based" in text


def test_model_pull_connection_drop_is_warning(ollama):
    ollama.pull_lines = [{"status": "pulling", "total": 1000, "completed": 10}] * 3 + [{"status": "success"}]
    ollama.drop_after = 1
    (state, text), _ = _run(_svc())
    assert state == "warn" and "rule-based" in text


def test_ollama_not_ready_is_warning(ollama):
    svc = _svc()
    svc.ollama_ready = False
    (state, text), _ = _run(svc)
    assert state == "warn" and ollama.pull_requests == 0


def test_skip_returns_while_download_continues(ollama):
    ollama.delay = 0.3
    ollama.pull_lines = [{"status": "pulling", "total": 100, "completed": c} for c in (10, 30, 60, 90)] + \
                        [{"status": "success"}]
    t0 = time.monotonic()
    (state, text), _ = _run(_svc(), skip_after_first=True)
    assert time.monotonic() - t0 < 1.0
    assert state == "warn" and "still downloading" in text
    assert ollama.read_to_end.wait(5)


def test_serve_command_frozen_and_source(monkeypatch):
    exe = r"C:\Users\Ebrahim Ali\AppData\Local\Programs\LIRES\LIRES.exe"
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", exe)
    assert services.serve_command(5000) == [exe, "--serve", "--port", "5000"]
    monkeypatch.delattr(sys, "frozen")
    cmd = services.serve_command(5000)
    assert cmd[1].endswith("launcher.py") and cmd[2:] == ["--serve", "--port", "5000"]


def test_frozen_skips_frontend_build(tmp_path, monkeypatch):
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)

    def boom(*a, **k):
        raise AssertionError("npm must not be looked up in the installed app")
    monkeypatch.setattr(services.shutil, "which", boom)
    assert services.Services().ensure_frontend() is None


def test_stop_all_interrupts_model_download(ollama):
    """Review I1: closing LIRES during the download must not leave a hidden process reading the stream."""
    ollama.delay = 0.5
    ollama.pull_lines = [{"status": "pulling", "total": 100, "completed": c} for c in range(1, 41)]
    svc, result = _svc(), {}
    t = threading.Thread(target=lambda: result.update(r=svc.ensure_model(lambda *a: None, threading.Event())))
    t.start()
    time.sleep(1.0)
    t0 = time.monotonic()
    svc.stop_all()
    t.join(5)
    assert not t.is_alive() and time.monotonic() - t0 < 1.5
    assert result["r"][0] == "warn"


def test_pull_read_timeout_allows_quiet_verification(ollama, monkeypatch):
    """Review M3: Ollama sends nothing while it verifies the 4.9 GB download; a short read timeout fails at the end."""
    assert services.PULL_READ_TIMEOUT >= 300
    monkeypatch.setattr(services, "PULL_READ_TIMEOUT", 3)
    ollama.delay = 1.5
    ollama.pull_lines = [{"status": "verifying sha256 digest"}, {"status": "success"}]
    (state, _), _ = _run(_svc())
    assert state == "done"
