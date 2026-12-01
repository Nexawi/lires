"""LIRES desktop launcher (the entry point of the desktop app and of the installed LIRES.exe).

One double-click starts everything LIRES needs and opens it in its own window, after a loading screen:
  1. Ollama (the local AI model server), and the AI model if it is not downloaded yet
  2. the web interface, rebuilt only when its source files changed (running from source only)
  3. the LIRES backend, which also serves the interface at http://localhost:5000
Closing the LIRES window stops the backend and Ollama again.

Usage from source (normally through LIRES.bat or the desktop shortcut):
    pythonw desktop\\launcher.py                 app window with loading screen
    python  desktop\\launcher.py --no-window     start everything, stop on Ctrl+C (used by tests)
    python  desktop\\launcher.py --prepare-model download the AI model with a progress window

Settings, read from .env (backend\\.env from source; %LOCALAPPDATA%\\LIRES\\.env when installed), all optional:
    LIRES_PORT=5000                   port for the backend and interface
    OLLAMA_MODEL=llama3.1:8b          AI model downloaded on first start
    DESKTOP_STOP_OLLAMA=always        always | started | never
        always  = stop Ollama on close, even if it was already running (default)
        started = stop Ollama only if LIRES started it
        never   = leave Ollama running
Logs: desktop\\logs (source) or %LOCALAPPDATA%\\LIRES\\logs (installed)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lires_desktop.app import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
