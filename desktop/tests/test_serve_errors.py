import sys
import types

from lires_desktop import serve as serve_mod


def _fake_app_module(monkeypatch, create_app):
    mod = types.ModuleType("app")
    mod.create_app = create_app
    monkeypatch.setitem(sys.modules, "app", mod)


def test_serve_failure_exits_with_message(monkeypatch, capsys):
    def boom():
        raise RuntimeError("could not connect to server: Network is unreachable")
    _fake_app_module(monkeypatch, boom)
    assert serve_mod.serve(5099) == 1
    err = capsys.readouterr().err
    assert "LIRES could not start: could not connect to server: Network is unreachable" in err


def test_source_mode_without_waitress_uses_builtin_server(monkeypatch):
    calls = []
    fake = types.SimpleNamespace(run=lambda **kw: calls.append(kw))
    _fake_app_module(monkeypatch, lambda: fake)
    monkeypatch.setitem(sys.modules, "waitress", None)
    monkeypatch.delattr(sys, "frozen", raising=False)
    assert serve_mod.serve(5098) == 0
    assert calls == [{"host": "127.0.0.1", "port": 5098, "threaded": True}]
