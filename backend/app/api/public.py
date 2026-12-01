"""Public job board (no login). v2: applying and tracking need a candidate account (see api/me.py)."""
from flask import Blueprint, current_app, jsonify

from ..extensions import db
from ..models import Company, JobPosting, User

bp = Blueprint("public", __name__)


@bp.get("/public/jobs")
def open_jobs():
    jobs = (JobPosting.query.join(Company, JobPosting.company_id == Company.company_id)
            .filter(JobPosting.status == "open", Company.status == "approved")
            .order_by(JobPosting.created_at.desc()).all())
    return jsonify(jobs=[{
        "company_name": j.company.name, "company_location": j.company.location,
        "job_id": j.job_id, "code": j.code, "title": j.title, "department": j.department, "location": j.location,
        "employment_type": j.employment_type, "description": j.description, "requirements": j.requirements,
        "min_experience": j.min_experience, "education_level": j.education_level,
        "key_skills": sorted({k for c in j.criteria_json or [] for k in (c.get("keywords") or [])})[:12],
        "posted": j.created_at.isoformat() + "Z",
    } for j in jobs])


# Demo accounts created by `flask seed`, in the order the login page lists them.
DEMO_ACCOUNTS = [("Candidate", "candidate@lires.bh"), ("HR Manager", "manager@lires.bh"), ("Recruiter", "recruiter@lires.bh"),
                 ("Other company", "manager@finserve.bh"), ("Platform admin", "admin@lires.bh")]


@bp.get("/public/demo-accounts")
def demo_accounts():
    """Login-page quick sign-in. Lists only demo users that exist and are active, so a real deployment that was never
    seeded shows nothing; SHOW_DEMO_ACCOUNTS=false hides the panel altogether."""
    if not current_app.config.get("SHOW_DEMO_ACCOUNTS", True):
        return jsonify(accounts=[], password=None)
    from ..seed import PASSWORD
    active = {u.email for u in User.query.filter(User.email.in_([e for _, e in DEMO_ACCOUNTS]), User.is_active.is_(True))}
    accounts = [{"label": label, "email": email} for label, email in DEMO_ACCOUNTS if email in active]
    return jsonify(accounts=accounts, password=PASSWORD if accounts else None)
