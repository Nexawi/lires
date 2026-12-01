"""The backend process of the desktop app:  LIRES.exe --serve --port 5000  (or launcher.py --serve when run from source).

All configuration arrives in the environment, prepared by firstrun.server_env() in the parent process."""
from __future__ import annotations

import os
import sys
import traceback

from . import paths


def _report(error: BaseException) -> None:
    """Write the reason to the backend log (the parent shows its last lines on the loading screen). Never let the
    exception escape: the installed LIRES.exe has no console, and an uncaught error would open a traceback dialog."""
    if sys.stderr is None:
        return
    traceback.print_exc(file=sys.stderr)
    print(f"LIRES could not start: {error}", file=sys.stderr, flush=True)


def serve(port: int) -> int:
    os.environ.setdefault("LIRES_STATIC_DIR", str(paths.static_dir()))  # the interface bundled with this app
    if not paths.is_frozen():
        backend = str(paths.ROOT / "backend")
        if backend not in sys.path:
            sys.path.insert(0, backend)
    try:
        from app import create_app
        app = create_app()
    except Exception as e:  # noqa: BLE001 — database unreachable, wrong .env, …
        _report(e)
        return 1
    try:
        from waitress import serve as waitress_serve
    except ImportError:
        if paths.is_frozen():
            raise
        # running from source with a backend\.venv made before waitress was added: Flask's own server still works
        app.run(host="127.0.0.1", port=port, threaded=True)
        return 0
    try:
        waitress_serve(app, host="127.0.0.1", port=port, threads=8, ident="LIRES")
    except Exception as e:  # noqa: BLE001 — e.g. the port was taken in the meantime
        _report(e)
        return 1
    return 0
