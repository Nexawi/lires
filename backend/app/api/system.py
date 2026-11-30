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
from ..services.reports import analytics_csv, download_headers
from .common import ADMIN, MANAGERS, STAFF, as_bool, company_id, err, qint, roles, scope_company

bp = Blueprint("system", __name__)


@bp.get("/health")
def health():
    return jsonify(status="ok", service="LIRES API", time=time.time())


def _scoped_job():
    jid = qint("job_id", 0)
    return scope_company(JobPosting.query.filter(JobPosting.job_id == jid), JobPosting).first() if jid else None


@bp.get("/analytics")
@roles(*STAFF)
def analytics():
    return jsonify(dashboard(_scoped_job(), company_id()))


@bp.get("/analytics/export.csv")
@roles(*STAFF)
def analytics_export():
    job = _scoped_job()
    audit("export.analytics_csv", "job", job.job_id if job else None, current_user.user_id)
    return Response(analytics_csv(dashboard(job, company_id())), mimetype="text/csv",
                    headers=download_headers("LIRES_dashboard.csv"))


@bp.get("/benchmarks")
@roles("admin", "manager", "recruiter")  # market reference data is global, not company data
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
    titles = [j.title for j in scope_company(JobPosting.query, JobPosting).filter(JobPosting.status != "closed").all()]
    n = svc.refresh_data(titles)
    audit("benchmark.refresh", None, None, current_user.user_id, roles=n)
    return jsonify(refreshed=n)


# ---------------- Settings & Supabase sync status ----------------
RUNTIME_KEYS = {"OLLAMA_MODEL": str, "OLLAMA_URL": str, "LLM_TEMPERATURE": float, "LLM_FALLBACK": as_bool}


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


@bp.get("/engine-status")
@roles("admin", "manager", "recruiter")
def engine_status():
    """Cheap endpoint for the header strip; cached for 30 s so navigation never waits on an Ollama probe."""
    cache = current_app.extensions.setdefault("engine_status_cache", {"t": 0.0, "v": None})
    if cache["v"] is None or time.time() - cache["t"] > 30:
        st = current_app.extensions["lires"]["engine"].status()
        cache["v"] = {k: st.get(k) for k in ("active_engine", "reachable", "model_available", "model")}
        cache["t"] = time.time()
    return jsonify(cache["v"])


@bp.get("/settings")
@roles("admin", "manager", "recruiter")
def get_settings():
    cfg = current_app.config
    eng = current_app.extensions["lires"]["engine"]
    url = db.engine.url
    is_pg = url.get_backend_name().startswith("postgres")
    tables = inspect(db.engine).get_table_names()
    counts = {m.__tablename__: db.session.query(m).count() for m in
              (User, JobPosting, Candidate, Application, EvaluationReport, SkillProfile, MarketBenchmark, AuditLog)} \
        if current_user.role == "admin" else {}  # platform-wide totals are not a company's business
    last = db.session.query(db.func.max(Application.evaluated_at)).scalar()
    admin = current_user.role == "admin"
    hidden = "hidden"
    return jsonify(
        llm=eng.status() | {"temperature": eng.ollama.temperature, "url": eng.ollama.url if admin else hidden,
                            "timeout": eng.ollama.timeout},
        database={"dialect": url.get_backend_name(),
                  "host": (url.host if is_pg else "local file") if admin else hidden,
                  "database": (url.database if is_pg else str(url.database).split("/")[-1]) if admin else hidden,
                  "is_supabase": bool(url.host and "supabase" in url.host),
                  "tables": tables, "row_counts": counts, "last_evaluation": last.isoformat() + "Z" if last else None,
                  "rls_script": "supabase/schema.sql"},
        storage={"local_dir": str(cfg["UPLOAD_DIR"]) if admin else hidden, "supabase_bucket": cfg["SUPABASE_BUCKET"]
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
                val = typ(b[key])
            except (TypeError, ValueError):
                return err(f"Invalid value for {key}")
            if key == "LLM_TEMPERATURE" and not 0 <= val <= 2:
                return err("Temperature must be between 0 and 2")
            if key == "OLLAMA_URL" and not str(val).startswith(("http://", "https://")):
                return err("Ollama URL must start with http:// or https://")
            row = db.session.get(SystemSetting, key) or SystemSetting(key=key)
            row.value = val
            db.session.add(row)
            changed[key] = val
    db.session.commit()
    apply_runtime_settings(current_app._get_current_object())
    current_app.extensions.pop("engine_status_cache", None)
    audit("settings.updated", None, None, current_user.user_id, **changed)
    return get_settings()


@bp.post("/settings/test-llm")
@roles(*ADMIN)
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
@roles("admin", "manager")
def audit_log():
    limit = min(500, request.args.get("limit", 100, type=int))
    q = AuditLog.query if current_user.role == "admin" else scope_company(AuditLog.query, AuditLog)
    rows = q.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return jsonify(items=[r.to_dict() for r in rows])
