import sys

from conftest import ROOT
from lires_desktop import app
from lires_desktop.startup import acquire_single_instance


def test_main_dispatches_serve(monkeypatch):
    seen = []
    monkeypatch.setattr(app, "serve", lambda port: seen.append(port) or 0)
    assert app.main(["--serve", "--port", "5099"]) == 0
    assert seen == [5099]
    assert "webview" not in sys.modules


def test_main_dispatches_prepare_model(monkeypatch):
    monkeypatch.setattr(app, "run_prepare_model", lambda: 7)
    assert app.main(["--prepare-model"]) == 7


def test_no_browser_fallback_left():
    files = [ROOT / "desktop" / "launcher.py", *sorted((ROOT / "desktop" / "lires_desktop").glob("*.py"))]
    for f in files:
        text = f.read_text(encoding="utf-8")
        for banned in ("webbrowser.open", "run_fallback", '"--browser"'):
            assert banned not in text, f"{banned} in {f.name}"


def test_second_instance_exits_with_message(tmp_path, monkeypatch):
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    shown = []
    monkeypatch.setattr(app, "_message", lambda title, text: shown.append(text))
    held = acquire_single_instance()
    assert held is not None
    try:
        assert app.run_app() == 0
    finally:
        held.close()
    assert shown == ["LIRES is already open."]


def test_window_engine_failure_shows_message(tmp_path, monkeypatch):
    """If the window engine fails to start, LIRES explains it instead of closing silently (and never opens a browser)."""
    import types
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    shown = []
    monkeypatch.setattr(app, "_message", lambda title, text: shown.append((title, text)))

    def boom(*a, **k):
        raise RuntimeError("WebView2 could not be loaded")
    class Hook(list):
        def __iadd__(self, fn):
            self.append(fn)
            return self
    window = types.SimpleNamespace(events=types.SimpleNamespace(closed=Hook(), loaded=None))
    fake = types.SimpleNamespace(settings={}, create_window=lambda *a, **k: window, start=boom, screens=[])
    monkeypatch.setitem(sys.modules, "webview", fake)
    assert app.run_app() == 1
    assert shown and "WebView2" in shown[0][1] and "could not be loaded" in shown[0][1]


def test_setup_bat_no_browser_promise():
    """The browser fallback is gone, so setup.bat must not promise it (review I3)."""
    assert "web browser" not in (ROOT / "desktop" / "setup.bat").read_text(encoding="utf-8")


def test_missing_webview2_shows_message(tmp_path, monkeypatch):
    """Review M1: without WebView2, pywebview silently falls back to Internet Explorer; LIRES must explain instead."""
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    shown = []
    monkeypatch.setattr(app, "_message", lambda title, text: shown.append(text))
    monkeypatch.setattr(app, "webview2_available", lambda: False)
    monkeypatch.setitem(sys.modules, "webview", None)  # must not even be imported
    assert app.run_app() == 1
    assert shown and "WebView2" in shown[0]


class _Hook(list):
    def __iadd__(self, fn):
        self.append(fn)
        return self


class _FakeWindow:
    def __init__(self):
        import threading
        loaded = threading.Event()
        loaded.set()
        self.events = types_ns(closed=_Hook(), loaded=loaded)
        self.destroyed = False

    def evaluate_js(self, code):
        pass

    def destroy(self):
        if not self.destroyed:
            self.destroyed = True
            for fn in list(self.events.closed):
                fn()


def types_ns(**kw):
    import types
    return types.SimpleNamespace(**kw)


def test_closing_window_during_model_download_ends_promptly(tmp_path, monkeypatch):
    """Review I1/M8: the user presses X in the installer's model window while Ollama (already running) streams the
    download; LIRES must exit at once instead of downloading on without a window."""
    import json
    import threading
    import time
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *a):
            pass

        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"models": []}')

        def do_POST(self):
            self.rfile.read(int(self.headers.get("Content-Length") or 0))
            self.send_response(200)
            self.end_headers()
            try:
                for c in range(1, 60):
                    self.wfile.write((json.dumps({"status": "pulling", "total": 100, "completed": c}) + "\n").encode())
                    self.wfile.flush()
                    time.sleep(0.5)
            except OSError:
                pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    monkeypatch.setenv("LIRES_HOME", str(tmp_path))
    (tmp_path / ".env").write_text(f"OLLAMA_URL=http://127.0.0.1:{srv.server_address[1]}\n")
    window = _FakeWindow()

    def start(func, **kw):  # like pywebview: the worker is not a daemon thread, start() waits for it
        t = threading.Thread(target=func)
        t.start()
        time.sleep(1.5)
        window.destroy()  # the user presses X
        t.join()

    fake = types_ns(settings={}, create_window=lambda *a, **k: window, start=start, screens=[])
    t0 = time.monotonic()
    app.WindowApp(fake, "model").run()
    assert time.monotonic() - t0 < 4
    srv.shutdown()
