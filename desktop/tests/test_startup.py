import threading

from lires_desktop import paths
from lires_desktop.startup import acquire_single_instance, run_model_setup, run_startup


class FakeUI:
    def __init__(self):
        self.steps, self.errors, self.opened, self.progress_calls = [], [], [], []

    def step(self, key, state, detail=""):
        self.steps.append((key, state))

    def progress(self, percent, text):
        self.progress_calls.append((percent, text))

    def error(self, message):
        self.errors.append(message)

    def open_main(self, url):
        self.opened.append(url)


class FakeServices:
    url = "http://localhost:5000"

    def __init__(self, ollama="AI model server started", ready=True, model=("done", "AI model ready"),
                 backend_error=None):
        self.ollama_text, self.ollama_ready, self.model_result, self.backend_error = ollama, ready, model, backend_error
        self.stopped = 0
        self.backend_started = False

    def start_ollama(self):
        return self.ollama_text

    def ensure_model(self, on_progress, skip):
        on_progress(50, "Downloading the AI model… 50% of 4.9 GB")
        return self.model_result

    def ensure_frontend(self):
        pass

    def start_backend(self):
        if self.backend_error:
            raise RuntimeError(self.backend_error)
        self.backend_started = True

    def stop_all(self):
        self.stopped += 1


def test_happy_path_order():
    ui = FakeUI()
    assert run_startup(FakeServices(), ui, threading.Event()) is True
    assert ui.steps == [("ai", "active"), ("ai", "done"), ("model", "active"), ("model", "done"),
                        ("server", "active"), ("server", "done"), ("open", "active"), ("open", "done")]
    assert ui.opened == ["http://localhost:5000/login"]


def test_backend_error_shows_message_and_stops():
    ui, svc = FakeUI(), FakeServices(backend_error="could not connect to server: Network is unreachable")
    assert run_startup(svc, ui, threading.Event()) is False
    assert ("server", "error") in ui.steps
    assert ui.errors and "Network is unreachable" in ui.errors[0]
    assert svc.stopped == 1 and ui.opened == []


def test_ai_missing_is_warning_not_error():
    ui = FakeUI()
    svc = FakeServices(ollama="Ollama not installed: CVs will be scored by the rule-based backup", ready=False,
                       model=("warn", "AI server not available: CVs will be scored by the rule-based backup"))
    assert run_startup(svc, ui, threading.Event()) is True
    assert ("ai", "warn") in ui.steps and ("model", "warn") in ui.steps
    assert ui.opened


def test_cancel_during_start():
    ui, svc = FakeUI(), FakeServices(backend_error="Start-up cancelled")
    assert run_startup(svc, ui, threading.Event()) is False
    assert svc.stopped == 1


def test_model_setup_runs_only_ai_steps():
    ui, svc = FakeUI(), FakeServices()
    assert run_model_setup(svc, ui, threading.Event()) is True
    assert {k for k, _ in ui.steps} == {"ai", "model"}
    assert not svc.backend_started and ui.opened == []


def test_model_setup_without_ollama_explains():
    ui, svc = FakeUI(), FakeServices(ollama="Ollama not installed: CVs will be scored by the rule-based backup",
                                     ready=False)
    assert run_model_setup(svc, ui, threading.Event()) is False
    assert ("ai", "error") in ui.steps
    assert ui.errors and "first time it starts" in ui.errors[0]


def test_single_instance():
    port = 47899
    first = acquire_single_instance(port)
    assert first is not None
    assert acquire_single_instance(port) is None
    first.close()
    third = acquire_single_instance(port)
    assert third is not None
    third.close()


def test_splash_has_api():
    html = paths.splash_file().read_text(encoding="utf-8")
    for needle in ("function setStep", "function setProgress", "function showError", "function setMode",
                   'data-step="ai"', 'data-step="model"', 'data-step="server"', 'data-step="open"',
                   "pywebview.api.skip_model()", "pywebview.api.retry()", "pywebview.api.open_logs()",
                   "pywebview.api.close()"):
        assert needle in html, needle


def test_single_instance_other_bind_errors_do_not_block(monkeypatch):
    """Review M4: a port Windows reserves (error 10013) or another bind failure must not stop LIRES from starting."""
    import socket as socket_mod

    def denied(self, addr):
        raise PermissionError(13, "access forbidden")
    monkeypatch.setattr(socket_mod.socket, "bind", denied)
    lock = acquire_single_instance(47898)
    assert lock is not None
    lock.close()
