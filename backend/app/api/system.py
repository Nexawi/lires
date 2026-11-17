"""Analytics dashboard (FR-10, UC-06), market benchmarks (FR-08), settings & audit log."""
import time

from flask import Blueprint, Response, current_app, jsonify, request
from flask_jwt_extended import current_user
from sqlalchemy import inspect

from ..extensions import db
from ..models import (Application, AuditLog, Candidate, EvaluationReport, JobPosting, MarketBenchmark,
                      SkillProfile, SystemSetting, User)
from ..services.analytics import dashboard
from ..services.audit import audit
from ..services.reports import analytics_csv
from .common import ANY, MANAGERS, err, roles

bp = Blueprint("system", __name__)


@bp.get("/health")
def health():
    return jsonify(status="ok", service="LIRES API", time=time.time())


@bp.get("/analytics")
@roles(*ANY)
def analytics():
    job = db.session.get(JobPosting, request.args.get("job_id", type=int) or 0)
    return jsonify(dashboard(job))


@bp.get("/analytics/export.csv")
@roles(*ANY)
def analytics_export():
    job = db.session.get(JobPosting, request.args.get("job_id", type=int) or 0)
    audit("export.analytics_csv", "job", job.job_id if job else None, current_user.user_id)
    return Response(analytics_csv(dashboard(job)), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=LIRES_dashboard.csv"})


@bp.get("/benchmarks")
@roles(*ANY)
def benchmarks():
    q = MarketBenchmark.query
    if request.args.get("job_title"):
        q = q.filter(MarketBenchmark.job_title == request.args["job_title"])
    rows = q.order_by(MarketBenchmark.job_title, MarketBenchmark.skill_name.is_(None).desc(),
                      MarketBenchmark.skill_name).all()
    return jsonify(items=[r.to_dict() for r in rows])


@bp.post("/benchmarks/refresh")
@roles(*MANAGERS)
def refresh_benchmarks():
    svc = current_app.extensions["lires"]["bench"]
    titles = [j.title for j in JobPosting.query.filter(JobPosting.status != "closed").all()]
    n = svc.refresh_data(titles)
    audit("benchmark.refresh", None, None, current_user.user_id, roles=n)
    return jsonify(refreshed=n)


# ---------------- Settings & Supabase sync status ----------------
RUNTIME_KEYS = {"OLLAMA_MODEL": str, "OLLAMA_URL": str, "LLM_TEMPERATURE": float, "LLM_FALLBACK": bool}


def apply_runtime_settings(app):
    """Load persisted admin settings into the live engine (called on start-up and after PUT /settings)."""
    eng = app.extensions["lires"]["engine"]
    for row in SystemSetting.query.filter(SystemSetting.key.in_(RUNTIME_KEYS.keys())).all():
        app.config[row.key] = row.value
    eng.ollama.model = app.config["OLLAMA_MODEL"]
    eng.ollama.url = app.config["OLLAMA_URL"].rstrip("/")
    eng.ollama.temperature = float(app.config["LLM_TEMPERATURE"])
    eng.fallback_enabled = bool(app.config["LLM_FALLBACK"])
    eng._down_until = 0


@bp.get("/settings")
@roles(*ANY)
def get_settings():
    cfg = current_app.config
    eng = current_app.extensions["lires"]["engine"]
    url = db.engine.url
    is_pg = url.get_backend_name().startswith("postgres")
    tables = inspect(db.engine).get_table_names()
    counts = {m.__tablename__: db.session.query(m).count() for m in
              (User, JobPosting, Candidate, Application, EvaluationReport, SkillProfile, MarketBenchmark, AuditLog)}
    last = db.session.query(db.func.max(Application.evaluated_at)).scalar()
    return jsonify(
        llm=eng.status() | {"temperature": eng.ollama.temperature, "url": eng.ollama.url,
                            "timeout": eng.ollama.timeout},
        database={"dialect": url.get_backend_name(), "host": url.host if is_pg else "local file",
                  "database": url.database if is_pg else str(url.database).split("/")[-1],
                  "is_supabase": bool(url.host and "supabase" in url.host),
                  "tables": tables, "row_counts": counts, "last_evaluation": last.isoformat() + "Z" if last else None,
                  "rls_script": "supabase/schema.sql"},
        storage={"local_dir": str(cfg["UPLOAD_DIR"]), "supabase_bucket": cfg["SUPABASE_BUCKET"]
                 if cfg["SUPABASE_URL"] and cfg["SUPABASE_SERVICE_KEY"] else None},
        market_api={"provider": "RapidAPI JSearch" if cfg["RAPIDAPI_KEY"] else "LIRES GCC Reference Dataset",
                    "configured": bool(cfg["RAPIDAPI_KEY"]), "cache_days": cfg["BENCHMARK_CACHE_DAYS"]},
        limits={"max_batch_files": cfg["MAX_BATCH_FILES"], "max_file_mb": cfg["MAX_FILE_MB"],
                "formats": sorted(cfg["ALLOWED_EXTENSIONS"]), "async": cfg["ASYNC_PROCESSING"],
                "workers": cfg["WORKERS"]},
        can_edit=current_user.role == "admin",
    )


@bp.put("/settings")
@roles("admin")
def put_settings():
    b = request.get_json(silent=True) or {}
    changed = {}
    for key, typ in RUNTIME_KEYS.items():
        if key in b:
            try:
                val = typ(b[key]) if typ is not bool else bool(b[key])
            except (TypeError, ValueError):
                return err(f"Invalid value for {key}")
            row = db.session.get(SystemSetting, key) or SystemSetting(key=key)
            row.value = val
            db.session.add(row)
            changed[key] = val
    db.session.commit()
    apply_runtime_settings(current_app._get_current_object())
    audit("settings.updated", None, None, current_user.user_id, **changed)
    return get_settings()


@bp.post("/settings/test-llm")
@roles(*MANAGERS)
def test_llm():
    eng = current_app.extensions["lires"]["engine"]
    eng._down_until = 0
    t0 = time.time()
    sample = ("Jane Doe\nSenior Python Developer\nManama, Bahrain\n6 years building Flask REST APIs, "
              "PostgreSQL, Docker and AWS. Led a team of 4. B.Sc. Computer Science.")
    res = eng.parse_resume(sample)
    return jsonify(engine=res.engine, latency_ms=int((time.time() - t0) * 1000),
                   sample_output={k: res.data.get(k) for k in ("name", "current_title", "years_experience",
                                                               "highest_education_level", "skills")},
                   usage=res.usage, status=eng.status())


@bp.get("/audit")
@roles(*MANAGERS)
def audit_log():
    limit = min(500, request.args.get("limit", 100, type=int))
    rows = AuditLog.query.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return jsonify(items=[r.to_dict() for r in rows])
