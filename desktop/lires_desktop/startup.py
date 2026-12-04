from __future__ import annotations

import errno
import logging
import os
import socket
import threading
from typing import Protocol

log = logging.getLogger("lires.desktop")

NO_OLLAMA_FOR_MODEL = ("Ollama is not installed or could not start, so the AI model can't be downloaded now. "
                       "LIRES will download it the first time it starts.")


class StartupUI(Protocol):
    def step(self, key: str, state: str, detail: str = "") -> None: ...
    def progress(self, percent: int | None, text: str) -> None: ...
    def error(self, message: str) -> None: ...
    def open_main(self, url: str) -> None: ...


def _ai_step(svc, ui: StartupUI) -> None:
    ui.step("ai", "active")
    text = svc.start_ollama()
    ui.step("ai", "warn" if "rule-based" in text else "done", text)


def run_startup(svc, ui: StartupUI, skip: threading.Event) -> bool:
    current = "ai"
    try:
        _ai_step(svc, ui)
        current = "model"
        ui.step("model", "active")
        state, text = svc.ensure_model(ui.progress, skip)
        ui.step("model", state, text)
        current = "server"
        ui.step("server", "active")
        svc.ensure_frontend()
        svc.start_backend()
        ui.step("server", "done", "LIRES server running")
        current = "open"
        ui.step("open", "active")
        ui.open_main(svc.url + "/login")
        ui.step("open", "done")
        return True
    except Exception as e:
        log.exception("start-up failed at step %s", current)
        ui.step(current, "error")
        svc.stop_all()
        ui.error(str(e))
        return False


def run_model_setup(svc, ui: StartupUI, skip: threading.Event) -> bool:
    try:
        ui.step("ai", "active")
        text = svc.start_ollama()
        if not svc.ollama_ready:
            ui.step("ai", "error", text)
            ui.error(NO_OLLAMA_FOR_MODEL)
            return False
        ui.step("ai", "done", text)
        ui.step("model", "active")
        state, text = svc.ensure_model(ui.progress, skip)
        ui.step("model", state, text)
        if state != "done" and not skip.is_set():
            ui.error(text + "\nLIRES will try again the first time it starts.")
        return state == "done"
    except Exception as e:
        log.exception("AI model setup failed")
        ui.error(str(e))
        return False


class _InstanceLock:
    def __init__(self, release=lambda: None):
        self._release = release

    def close(self) -> None:
        release, self._release = self._release, (lambda: None)
        release()


def _windows_mutex() -> "_InstanceLock | None | bool":
    try:
        import ctypes
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        handle = kernel32.CreateMutexW(None, False, "Local\\LIRES-desktop-single-instance")
        if not handle:
            return False
        if ctypes.get_last_error() == 183:
            kernel32.CloseHandle(handle)
            return None
        return _InstanceLock(lambda: kernel32.CloseHandle(handle))
    except Exception:
        return False


def acquire_single_instance(port: int = 47811) -> _InstanceLock | None:
    if os.name == "nt":
        lock = _windows_mutex()
        if lock is not False:
            return lock
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if os.name == "nt":
        s.setsockopt(socket.SOL_SOCKET, getattr(socket, "SO_EXCLUSIVEADDRUSE", 0xFFFFFFFB), 1)
    try:
        s.bind(("127.0.0.1", port))
        s.listen(1)
        return _InstanceLock(s.close)
    except OSError as e:
        s.close()
        if e.errno in (errno.EADDRINUSE, 10048):
            return None
        log.warning("single-instance check unavailable (%s); starting anyway", e)
        return _InstanceLock()
