"""The LIRES desktop application: loading window → main window; closing the main window stops everything.

    LIRES.exe                    app (loading screen, then the LIRES window)
    LIRES.exe --prepare-model    installer step: download the AI model, showing progress, then close
    LIRES.exe --serve --port N   backend child process (started by the app itself)
    LIRES.exe --no-window        start the services without a window; Ctrl+C stops them (tests)
"""
from __future__ import annotations

import argparse
import atexit
import json
import logging
import os
import signal
import sys
import threading
import time

from . import paths
from .firstrun import prepare_data_dir
from .serve import serve
from .services import Services
from .startup import acquire_single_instance, run_model_setup, run_startup

log = logging.getLogger("lires.desktop")

ALREADY_OPEN = "LIRES is already open."
WEBVIEW_MISSING = ("LIRES needs the Microsoft Edge WebView2 Runtime. Reinstall LIRES or install it from "
                   "https://go.microsoft.com/fwlink/p/?LinkId=2124703")


def _setup() -> None:
    prepare_data_dir()
    logging.basicConfig(filename=paths.logs_dir() / "launcher.log", level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s")


def webview2_available() -> bool:
    """Whether the Microsoft Edge WebView2 Runtime is installed (the registry keys its installer writes). Without it
    pywebview would quietly fall back to Internet Explorer, which cannot run LIRES."""
    if os.name != "nt":
        return True
    import winreg
    key = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    for root, sub in ((winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\" + key),
                      (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\" + key), (winreg.HKEY_CURRENT_USER, "Software\\" + key)):
        try:
            with winreg.OpenKey(root, sub) as k:
                version, _ = winreg.QueryValueEx(k, "pv")
            if version and version != "0.0.0.0":
                return True
        except OSError:
            continue
    return False


def _message(title: str, text: str) -> None:
    """A native message box (the app has no console)."""
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, text, title, 0x40)
            return
        except Exception:  # noqa: BLE001
            pass
    print(f"{title}\n{text}", file=sys.stderr)


# --------------------------------------------------------------------------------------------------------- windows
class WebviewUI:
    """StartupUI implemented on the loading window's JavaScript functions."""

    def __init__(self, win: "WindowApp"):
        self._win = win

    def _js(self, code: str) -> None:
        try:
            self._win.splash.evaluate_js(code)
        except Exception:  # noqa: BLE001 — the window may already be closed
            pass

    def step(self, key, state, detail=""):
        self._js(f"setStep({json.dumps(key)}, {json.dumps(state)}, {json.dumps(detail)})")

    def progress(self, percent, text):
        self._js(f"setProgress({json.dumps(percent)}, {json.dumps(text)})")

    def error(self, message):
        self._js(f"showError({json.dumps(message)})")

    def open_main(self, url):
        self._win.open_main(url)


class SplashApi:
    """Functions the loading window's buttons call (pywebview js_api). Private attributes are not exposed to JS."""

    def __init__(self, win: "WindowApp"):
        self._win = win

    def skip_model(self):
        self._win.skip.set()

    def retry(self):
        self._win.retry()

    def open_logs(self):
        if os.name == "nt":
            os.startfile(str(paths.logs_dir()))  # noqa: S606

    def close(self):
        self._win.close_splash()


class WindowApp:
    """One window: it opens small with the loading screen, then grows and loads LIRES.

    A single window is used on purpose: with saved logins (persistent storage), a second window created after start-up
    does not load its page in some window engines, so the loading screen and the app share the same window."""

    SPLASH_SIZE = (560, 420)
    MAIN_SIZE = (1440, 900)

    def __init__(self, webview, mode: str = "app"):
        self.webview = webview
        self.mode = mode
        self.skip = threading.Event()
        self.svc: Services | None = None
        self.splash = None  # the LIRES window (named for the loading screen it shows first)
        self._busy = threading.Lock()
        self.ui = WebviewUI(self)

    def run(self) -> int:
        wv = self.webview
        wv.settings["ALLOW_DOWNLOADS"] = True                  # PDF / CSV exports
        wv.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True   # mailto: and outside links only
        w, h = self.SPLASH_SIZE
        self.splash = wv.create_window("LIRES", html=paths.splash_file().read_text(encoding="utf-8"), width=w,
                                       height=h, min_size=(w, h), background_color="#0b1220",
                                       js_api=SplashApi(self))
        self.splash.events.closed += self.stop  # closing the window at any time stops everything
        icon = paths.icon_file()
        wv.start(self._worker, private_mode=False, storage_path=str(paths.webview_dir()),
                 icon=str(icon) if icon.exists() else None)
        self.stop()
        return 0

    def _worker(self) -> None:
        try:
            self.splash.events.loaded.wait(15)
        except Exception:  # noqa: BLE001
            time.sleep(1)
        if self.mode == "model":
            self.ui._js("setMode('model')")
        self._start()

    def _start(self) -> None:
        with self._busy:
            self.skip.clear()
            self.svc = Services()
            if self.mode == "model":
                self.svc.stop_ollama = "started"  # setup leaves an Ollama it found running alone
                ok = run_model_setup(self.svc, self.ui, self.skip)
                self.svc.stop_all()
                if ok or self.skip.is_set():
                    time.sleep(2 if ok else 0)
                    self._destroy(self.splash)
            else:
                run_startup(self.svc, self.ui, self.skip)

    def retry(self) -> None:
        if self._busy.locked():
            return
        self.ui._js("resetAll()")
        threading.Thread(target=self._start, daemon=True).start()

    def open_main(self, url: str) -> None:
        win = self.splash
        width, height = self.MAIN_SIZE
        try:  # small laptop screens (1366×768): keep the window inside the screen, centred
            screen = self.webview.screens[0]
            width, height = min(width, screen.width - 40), min(height, screen.height - 80)
            win.resize(width, height)
            win.move(max(0, (screen.width - width) // 2), max(0, (screen.height - height) // 2))
        except Exception:  # noqa: BLE001
            win.resize(width, height)
        win.load_url(url)

    def close_splash(self) -> None:
        self.stop()
        self._destroy(self.splash)

    @staticmethod
    def _destroy(window) -> None:
        try:
            window.destroy()
        except Exception:  # noqa: BLE001
            pass

    def stop(self) -> None:
        if self.svc is not None:
            self.svc.stop_all()


def _run_windowed(mode: str) -> int:
    _setup()
    lock = acquire_single_instance()
    if lock is None:
        _message("LIRES", ALREADY_OPEN)
        return 0
    if not webview2_available():
        lock.close()
        _message("LIRES could not start", WEBVIEW_MISSING)
        return 1
    try:
        import webview
    except Exception as e:  # noqa: BLE001 — not installed, or its Windows dependency failed to load
        lock.close()
        log.exception("window engine unavailable")
        _message("LIRES could not start", f"{WEBVIEW_MISSING}\n\n{e}")
        return 1
    win = WindowApp(webview, mode)
    atexit.register(win.stop)
    try:
        return win.run()
    except Exception as e:  # noqa: BLE001 — the window engine failed to start
        log.exception("window failed")
        win.stop()
        _message("LIRES could not start", f"{WEBVIEW_MISSING}\n\n{e}")
        return 1
    finally:
        lock.close()


def run_app() -> int:
    return _run_windowed("app")


def run_prepare_model() -> int:
    _run_windowed("model")
    return 0  # setup never fails because of the AI model


def run_headless(exit_after: float | None) -> int:
    _setup()
    svc = Services(status=lambda m: print(m, flush=True))
    atexit.register(svc.stop_all)
    try:
        print(svc.start_all(), flush=True)
    except Exception as e:  # noqa: BLE001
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


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="LIRES", description="LIRES desktop application")
    ap.add_argument("--no-window", action="store_true", help="start the services without a window; Ctrl+C stops them")
    ap.add_argument("--prepare-model", action="store_true", help="download the AI model (used by the installer)")
    ap.add_argument("--exit-after", type=float, default=None, help=argparse.SUPPRESS)  # tests
    ap.add_argument("--serve", action="store_true", help=argparse.SUPPRESS)          # backend child process
    ap.add_argument("--port", type=int, default=5000, help=argparse.SUPPRESS)
    a = ap.parse_args(argv)
    if a.serve:
        return serve(a.port)
    if a.prepare_model:
        return run_prepare_model()
    if a.no_window:
        return run_headless(a.exit_after)
    return run_app()
