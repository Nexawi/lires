import sys
from pathlib import Path

import pytest

from lires_desktop import firstrun, paths


@pytest.fixture
def frozen(tmp_path, monkeypatch):
    bundle = tmp_path / "bundle"
    (bundle / "defaults" / "uploads").mkdir(parents=True)
    (bundle / "defaults" / "default.env").write_text("DATABASE_URL=postgresql://x\nLIRES_PORT=5000\n")
    (bundle / "defaults" / "uploads" / "seed_01.pdf").write_bytes(b"%PDF-1.4 test")
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(bundle), raising=False)
    home = tmp_path / "Ebrahim Ali" / "LIRES"
    monkeypatch.setenv("LIRES_HOME", str(home))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    return bundle


def test_first_run_copies_defaults(frozen):
    firstrun.prepare_data_dir()
    assert "DATABASE_URL=postgresql://x" in paths.env_file().read_text()
    assert (paths.data_dir() / "uploads" / "seed_01.pdf").exists()
    assert paths.logs_dir().is_dir()


def test_existing_env_is_never_overwritten(frozen):
    paths.data_dir().mkdir(parents=True)
    paths.env_file().write_text("LIRES_PORT=5055\n")
    firstrun.prepare_data_dir()
    assert "LIRES_PORT=5055" in paths.env_file().read_text()
    assert "postgresql://x" not in paths.env_file().read_text()


def test_server_env_frozen_paths(frozen):
    firstrun.prepare_data_dir()
    env = firstrun.server_env(5000)
    assert env["APP_BASE_URL"] == "http://localhost:5000"
    assert Path(env["UPLOAD_DIR"]).parent == paths.data_dir()
    assert Path(env["LIRES_STATIC_DIR"]).parts[-2:] == ("frontend", "dist")
    assert env["DATABASE_URL"] == "postgresql://x"
    assert env["FLASK_DEBUG"] == "0"


def test_server_env_sqlite_default_when_no_database_url(frozen):
    (frozen / "defaults" / "default.env").write_text("")
    firstrun.prepare_data_dir()
    url = firstrun.server_env(5000)["DATABASE_URL"]
    assert url.startswith("sqlite:///")
    assert "Ebrahim Ali" in url


def test_source_mode_uses_backend_folder(monkeypatch):
    monkeypatch.delattr(sys, "frozen", raising=False)
    monkeypatch.delenv("LIRES_HOME", raising=False)
    assert paths.data_dir() == paths.ROOT / "backend"
    assert paths.logs_dir() == paths.ROOT / "desktop" / "logs"
    assert paths.static_dir() == paths.ROOT / "frontend" / "dist"
