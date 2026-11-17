"""LIRES — LLM-Based Intelligent Recruitment Evaluation System (Flask application factory)."""
import logging
import sys
from pathlib import Path

from flask import Flask, jsonify, send_from_directory
from werkzeug.exceptions import HTTPException

from .config import Config
from .extensions import cors, db, jwt


def _is_cli_task() -> bool:
    return any(cmd in sys.argv for cmd in ("seed", "make-samples", "create-admin", "shell", "routes"))


def _migrate(app):
    """Additive, idempotent column migrations for databases created by an earlier version (SQLite/Postgres)."""
    from sqlalchemy import inspect, text
    wanted = {"applications": {"hold_status": "VARCHAR(20)"}, "candidates": {"storage_object": "VARCHAR(400)"}}
    insp = inspect(db.engine)
    with db.engine.begin() as conn:
        for table, cols in wanted.items():
            have = {c["name"] for c in insp.get_columns(table)}
            for col, ddl in cols.items():
                if col not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))


def create_app(config_class=Config) -> Flask:
    static_dir = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    app = Flask(__name__, static_folder=None)
    app.config.from_object(config_class)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})

    from .api import applications, auth, jobs, public, reports, system
    for bp in (auth.bp, jobs.bp, applications.bp, reports.bp, system.bp, public.bp):
        app.register_blueprint(bp, url_prefix="/api")

    from .services.pipeline import make_engine_bundle
    app.extensions["lires"] = make_engine_bundle(app.config)

    with app.app_context():
        Path(app.config["UPLOAD_DIR"]).mkdir(parents=True, exist_ok=True)
        db.create_all()
        _migrate(app)
        system.apply_runtime_settings(app)
        if not app.testing and not _is_cli_task():
            from .services.pipeline import recover_stuck
            recover_stuck()  # applications left mid-pipeline by a restart are re-queued

    @app.errorhandler(HTTPException)
    def _http(e):
        if not str(getattr(e, "code", "")).startswith(("4", "5")):
            return e
        return jsonify(error=e.description if e.code != 413 else
                       "Upload too large — reduce the batch size or file size"), e.code

    @app.errorhandler(Exception)
    def _crash(e):  # never leak resume contents / stack traces to clients (Report §5.2.8)
        logging.getLogger("lires").exception("unhandled error")
        db.session.rollback()
        return jsonify(error="Internal server error"), 500

    # Serve the built React app (single-container deployment)
    if static_dir.exists():
        @app.get("/", defaults={"path": ""})
        @app.get("/<path:path>")
        def spa(path):
            if path == "api" or path.startswith("api/"):
                return jsonify(error="Not found"), 404  # unknown API routes must not return the SPA HTML
            target = static_dir / path
            if path and target.is_file():
                return send_from_directory(static_dir, path)
            return send_from_directory(static_dir, "index.html")

    from .seed import register_cli
    register_cli(app)
    return app
