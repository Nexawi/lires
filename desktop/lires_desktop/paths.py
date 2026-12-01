"""Where LIRES finds its files, both when run from the source folder and when installed (PyInstaller build).

Installed:  program files are read-only (sys._MEIPASS); everything LIRES writes lives in %LOCALAPPDATA%\\LIRES.
Source:     the repository layout is used as before (backend\\.env, backend\\uploads, desktop\\logs).
LIRES_HOME overrides the data folder in both modes.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # repository root when running from source


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def resource_dir() -> Path:
    return Path(getattr(sys, "_MEIPASS")) if is_frozen() else ROOT


def data_dir() -> Path:
    home = os.getenv("LIRES_HOME", "").strip()
    if home:
        return Path(home)
    if is_frozen():
        base = os.getenv("LOCALAPPDATA")
        return Path(base) / "LIRES" if base else Path.home() / ".lires"
    return ROOT / "backend"


def env_file() -> Path:
    return data_dir() / ".env"


def logs_dir() -> Path:
    return data_dir() / "logs" if is_frozen() else ROOT / "desktop" / "logs"


def webview_dir() -> Path:
    return data_dir() / "webview" if is_frozen() else ROOT / "desktop" / ".webview"


def static_dir() -> Path:
    return resource_dir() / "frontend" / "dist"


def icon_file() -> Path:
    return resource_dir() / "desktop" / "lires.ico"


def splash_file() -> Path:
    return Path(__file__).resolve().parent / "splash.html"
