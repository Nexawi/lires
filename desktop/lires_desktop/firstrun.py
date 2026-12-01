"""First start on a PC: create the data folder, copy the bundled settings and CVs, and build the backend environment."""
from __future__ import annotations

import os
import shutil

from . import paths


def prepare_data_dir() -> None:
    """Create the data and log folders. When installed, copy the bundled defaults once; never overwrite user files."""
    paths.data_dir().mkdir(parents=True, exist_ok=True)
    paths.logs_dir().mkdir(parents=True, exist_ok=True)
    if not paths.is_frozen():
        return
    defaults = paths.resource_dir() / "defaults"
    env_src = defaults / "default.env"
    if env_src.is_file() and not paths.env_file().exists():
        shutil.copy2(env_src, paths.env_file())
    uploads_src = defaults / "uploads"
    if uploads_src.is_dir():
        target = paths.data_dir() / "uploads"
        for f in uploads_src.rglob("*"):
            if f.is_file():
                dest = target / f.relative_to(uploads_src)
                if not dest.exists():
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(f, dest)


def read_env() -> dict[str, str]:
    """The .env file as a dict (python-dotenv when available, otherwise a simple KEY=VALUE reader)."""
    path = paths.env_file()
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


def server_env(port: int) -> dict[str, str]:
    """Environment for the backend child process: the system environment, then .env values not already set,
    then the values the desktop app must control."""
    env = dict(os.environ)
    for k, v in read_env().items():
        env.setdefault(k, v)
    env.update(APP_BASE_URL=f"http://localhost:{port}",  # links in emails must point at this app
               FLASK_DEBUG="0", PYTHONUNBUFFERED="1", LIRES_STATIC_DIR=str(paths.static_dir()))
    if paths.is_frozen():
        data = paths.data_dir()
        env["UPLOAD_DIR"] = str(data / "uploads")
        env["SECRET_FILE"] = str(data / "instance" / "secret.key")
        if not env.get("DATABASE_URL", "").strip():
            env["DATABASE_URL"] = "sqlite:///" + (data / "lires.db").as_posix()
    return env
