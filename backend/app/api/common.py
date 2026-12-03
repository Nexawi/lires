"""Shared API helpers: role-based access control (FR-11, Report §5.2.1) and error responses."""
from functools import wraps

import mimetypes

from flask import jsonify, request, send_file
from flask_jwt_extended import current_user, verify_jwt_in_request

from ..extensions import db, jwt
from ..models import User


@jwt.user_lookup_loader
def _load_user(_header, data):
    return db.session.get(User, int(data["sub"]))


@jwt.user_lookup_error_loader
def _user_missing(_header, _data):
    return jsonify(error="Account not found"), 401


def roles(*allowed: str):
    """Server-side permission check — hiding a button in React is not security (Report §5.2.1)."""
    def deco(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            if current_user is None or not current_user.is_active:
                return jsonify(error="Account disabled"), 403
            if current_user.is_staff and (current_user.company is None or current_user.company.status == "suspended"):
                return jsonify(error="Your company account is suspended. Contact the platform administrator."), 403
            if allowed and current_user.role not in allowed:
                return jsonify(error="You do not have permission for this action"), 403
            return fn(*args, **kwargs)
        return wrapper
    return deco


# v2 roles: the platform admin manages companies/users/settings but never sees CVs or applications (PDPL).
STAFF = ("manager", "recruiter")
MANAGERS = ("manager",)
ADMIN = ("admin",)
CANDIDATE = ("candidate",)
AUTHENTICATED = ("admin", "manager", "recruiter", "candidate")


def company_id() -> int:
    """Company of the current staff user (every HR query is filtered by it)."""
    from flask import abort
    cid = getattr(current_user, "company_id", None)
    if not cid or not current_user.is_staff:
        abort(403, description="You do not have permission for this action")
    return cid


def scope_company(query, model, cid: int | None = None):
    """Restrict `query` over `model` to the current company. One place, so a missing filter is a missing call."""
    from ..models import (Application, AuditLog, Candidate, EvaluationReport, Interview, JobPosting, User)
    cid = cid or company_id()
    if model is JobPosting:
        return query.filter(JobPosting.company_id == cid)
    if model is Application:
        return query.filter(Application.job_id.in_(db.session.query(JobPosting.job_id)
                                                   .filter(JobPosting.company_id == cid)))
    if model is EvaluationReport:
        return query.filter(EvaluationReport.application_id.in_(
            scope_company(db.session.query(Application.application_id), Application, cid)))
    if model is Interview:
        return query.filter(Interview.application_id.in_(
            scope_company(db.session.query(Application.application_id), Application, cid)))
    if model is Candidate:
        applied = scope_company(db.session.query(Application.candidate_id), Application, cid)
        return query.filter(db.or_(Candidate.company_id == cid, Candidate.candidate_id.in_(applied)))
    if model is User:
        return query.filter(User.company_id == cid)
    if model is AuditLog:
        return query.filter(AuditLog.company_id == cid)
    raise TypeError(f"no company scope for {model.__name__}")


def get_scoped_or_404(model, pk):
    """Object by id inside the current company; anything else is 'not found' so ids cannot be probed."""
    from flask import abort
    pk_col = model.__mapper__.primary_key[0]
    obj = scope_company(model.query.filter(pk_col == pk), model).first() if pk is not None else None
    if obj is None:
        abort(404, description=f"{model.__name__} not found")
    return obj


def err(msg: str, code: int = 400, **extra):
    return jsonify(error=msg, **extra), code


def get_or_404(model, pk):
    obj = db.session.get(model, pk)
    if obj is None:
        from flask import abort
        abort(404, description=f"{model.__name__} not found")
    return obj


# ---------------- input parsing (bad input → 400, never 500) ----------------
def qint(name: str, default=None, source=None):
    from flask import abort, request
    raw = (source if source is not None else request.args).get(name)
    if raw in (None, ""):
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        abort(400, description=f"'{name}' must be an integer")


def qfloat(name: str, default=None, source=None, lo: float | None = None, hi: float | None = None):
    from flask import abort, request
    raw = (source if source is not None else request.args).get(name)
    if raw in (None, ""):
        return default
    try:
        val = float(raw)
    except (TypeError, ValueError):
        abort(400, description=f"'{name}' must be a number")
    if (lo is not None and val < lo) or (hi is not None and val > hi):
        abort(400, description=f"'{name}' must be between {lo:g} and {hi:g}")
    return val


def as_bool(v) -> bool:
    if isinstance(v, str):
        return v.strip().lower() in {"1", "true", "yes", "on"}
    return bool(v)


# ---------------- in-process sliding-window rate limiter ----------------
def rate_limited(bucket: str, key: str, limit: tuple[int, int]) -> bool:
    """True when `key` exceeded `limit` = (max_hits, window_seconds). State lives on the app so tests are isolated.
    Single-process by design (one gunicorn worker); use Flask-Limiter + Redis if you scale out."""
    import threading
    import time
    from flask import current_app
    store = current_app.extensions.setdefault("rate_limits", {"lock": threading.Lock(), "hits": {}})
    max_hits, window = limit
    now = time.time()
    with store["lock"]:
        hits = [t for t in store["hits"].get((bucket, key), []) if now - t < window]
        if len(hits) >= max_hits:
            store["hits"][(bucket, key)] = hits
            return True
        hits.append(now)
        store["hits"][(bucket, key)] = hits
        return False


def client_ip() -> str:
    import os
    from flask import request
    if os.getenv("TRUST_PROXY", "").lower() in {"1", "true"}:  # only behind a reverse proxy you control
        fwd = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        if fwd:
            return fwd
    return request.remote_addr or "?"


CV_MIMETYPES = {".pdf": "application/pdf",
                ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ".doc": "application/msword"}


def send_cv(path: str, filename: str):
    """A CV file as a download, or inline (`?inline=1`) for the in-app viewer."""
    inline = request.args.get("inline") == "1"
    ext = ("." + filename.rsplit(".", 1)[-1].lower()) if "." in (filename or "") else ""
    mimetype = CV_MIMETYPES.get(ext) or mimetypes.guess_type(filename or "")[0] or "application/octet-stream"
    resp = send_file(path, as_attachment=not inline, download_name=filename, mimetype=mimetype)
    if inline:
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Cache-Control"] = "no-store"  # browser caches ignore Authorization: never reuse a CV across sign-ins
    return resp
