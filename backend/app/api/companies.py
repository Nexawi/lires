"""Company profile (company staff) and platform administration: approving companies, the email outbox (v2)."""
from flask import Blueprint, jsonify, request
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import COMPANY_STATUSES, Company, EmailOutbox, JobPosting, User, utcnow
from ..services.audit import audit
from .common import ADMIN, MANAGERS, STAFF, company_id, err, get_or_404, roles

bp = Blueprint("companies", __name__)

FIELDS = {"name": 160, "industry": 120, "website": 255, "location": 120, "size": 40, "logo_url": 400}


@bp.get("/company")
@roles(*STAFF)
def get_company():
    return jsonify(company=db.session.get(Company, company_id()).to_dict())


@bp.put("/company")
@roles(*MANAGERS)
def put_company():
    c = db.session.get(Company, company_id())
    b = request.get_json(silent=True) or {}
    for f, n in FIELDS.items():
        if f not in b:
            continue
        val = (str(b[f] or "").strip()[:n]) or None
        if f == "name":
            if not val or len(val) < 2:
                return err("Company name is required")
            clash = Company.query.filter(db.func.lower(Company.name) == val.lower(),
                                         Company.company_id != c.company_id).first()
            if clash:
                return err("A company with this name is already registered", 409)
        if f in ("website", "logo_url") and val and not val.startswith(("http://", "https://")):
            return err(f"{f.replace('_', ' ').title()} must start with http:// or https://")
        setattr(c, f, val)
    if "description" in b:
        c.description = (str(b["description"] or "")[:4000]) or None
    db.session.commit()  # status is never editable here: only the platform admin approves or suspends
    audit("company.updated", "company", c.company_id, current_user.user_id, fields=list(b))
    return jsonify(company=c.to_dict())


# ---------------- platform admin ----------------
def _admin_row(c: Company) -> dict:
    jobs = JobPosting.query.filter_by(company_id=c.company_id)
    return {**c.to_dict(),
            "staff_count": User.query.filter_by(company_id=c.company_id).count(),
            "job_count": jobs.count(), "open_jobs": jobs.filter(JobPosting.status == "open").count(),
            "managers": [{"name": u.name, "email": u.email, "email_verified": u.email_verified}
                         for u in User.query.filter_by(company_id=c.company_id, role="manager")]}


@bp.get("/admin/companies")
@roles(*ADMIN)
def admin_companies():
    q = Company.query
    if request.args.get("status") in COMPANY_STATUSES:
        q = q.filter(Company.status == request.args["status"])
    return jsonify(items=[_admin_row(c) for c in q.order_by(Company.created_at.desc()).all()])


def _set_status(cid: int, status: str):
    c = get_or_404(Company, cid)
    if c.status != status:
        c.status = status
        if status == "approved":
            c.approved_at, c.approved_by = utcnow(), current_user.user_id
        db.session.commit()
        audit(f"company.{status}", "company", c.company_id, current_user.user_id, company_id=c.company_id)
        from ..services.notify import on_company_status
        on_company_status(c)
    return jsonify(company=_admin_row(c))


@bp.post("/admin/companies/<int:cid>/approve")
@roles(*ADMIN)
def approve(cid):
    return _set_status(cid, "approved")


@bp.post("/admin/companies/<int:cid>/suspend")
@roles(*ADMIN)
def suspend(cid):
    return _set_status(cid, "suspended")


@bp.get("/admin/outbox")
@roles(*ADMIN)
def outbox():
    q = EmailOutbox.query
    if request.args.get("status"):
        q = q.filter(EmailOutbox.status == request.args["status"])
    limit = max(1, min(500, request.args.get("limit", 100, type=int)))
    return jsonify(items=[e.to_dict() for e in q.order_by(EmailOutbox.email_id.desc()).limit(limit).all()])
