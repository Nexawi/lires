from __future__ import annotations

import os
import sys
import traceback

from . import paths


def _report(error: BaseException) -> None:
    if sys.stderr is None:
        return
    traceback.print_exc(file=sys.stderr)
    print(f"LIRES could not start: {error}", file=sys.stderr, flush=True)


def serve(port: int) -> int:
    os.environ.setdefault("LIRES_STATIC_DIR", str(paths.static_dir()))
    if not paths.is_frozen():
        backend = str(paths.ROOT / "backend")
        if backend not in sys.path:
            sys.path.insert(0, backend)
    try:
        from app import create_app
        app = create_app()
    except Exception as e:
        _report(e)
        return 1
    try:
        from waitress import serve as waitress_serve
    except ImportError:
        if paths.is_frozen():
            raise
        app.run(host="127.0.0.1", port=port, threaded=True)
        return 0
    try:
        waitress_serve(app, host="127.0.0.1", port=port, threads=8, ident="LIRES")
    except Exception as e:
        _report(e)
        return 1
    return 0
