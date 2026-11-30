"""Public job board (no login). v2: applying and tracking need a candidate account (see api/me.py)."""
from flask import Blueprint, jsonify

from ..extensions import db
from ..models import Company, JobPosting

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
