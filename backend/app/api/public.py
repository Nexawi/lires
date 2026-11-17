"""Public applicant portal: open jobs, self-service resume submission, application status tracking."""
import re

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import Application, Candidate, JobPosting
from ..services.audit import audit
from ..services.pipeline import submit
from .applications import create_applications
from .common import err

bp = Blueprint("public", __name__)

PUBLIC_STAGES = [
    ("received", "Application Received"), ("processing", "AI Screening"), ("evaluated", "Under HR Review"),
    ("shortlisted", "Shortlisted"), ("interview", "Interview"), ("hired", "Offer"),
]


@bp.get("/public/jobs")
def open_jobs():
    jobs = JobPosting.query.filter_by(status="open").order_by(JobPosting.created_at.desc()).all()
    return jsonify(jobs=[{
        "job_id": j.job_id, "code": j.code, "title": j.title, "department": j.department, "location": j.location,
        "employment_type": j.employment_type, "description": j.description, "requirements": j.requirements,
        "min_experience": j.min_experience, "education_level": j.education_level,
        "key_skills": sorted({k for c in j.criteria_json or [] for k in (c.get("keywords") or [])})[:12],
        "posted": j.created_at.isoformat() + "Z",
    } for j in jobs])


@bp.post("/public/apply")
def apply():
    f = request.form
    job = db.session.get(JobPosting, f.get("job_id", type=int) or 0)
    if job is None or job.status != "open":
        return err("This position is not accepting applications")
    name, email = (f.get("name") or "").strip(), (f.get("email") or "").strip().lower()
    if len(name) < 2 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return err("Please provide your full name and a valid email address")
    if f.get("consent") not in ("true", "1", "on", "yes"):
        return err("Consent to data processing is required (PDPL)")
    existing = (Application.query.join(Candidate)
                .filter(Candidate.email == email, Application.job_id == job.job_id).first())
    if existing:
        return err(f"You have already applied for this role. Your tracking code is {existing.tracking_code}.", 409)
    file = request.files.get("file")
    if file is None:
        return err("Please attach your resume (PDF or DOCX)")
    salary = f.get("expected_salary", type=float)
    created, rejected = create_applications(job, [file], None, source="portal", consent=True,
                                            prefill={"name": name, "email": email, "phone": f.get("phone"),
                                                     "expected_salary": salary})
    if rejected:
        return err(rejected[0]["reason"])
    app = created[0]
    audit("portal.application", "application", app.application_id, None, job=job.code)
    submit([app.application_id])
    return jsonify(tracking_code=app.tracking_code, job_title=job.title, email=email), 201


@bp.get("/public/status")
def status():
    code = (request.args.get("code") or "").strip().upper()
    email = (request.args.get("email") or "").strip().lower()
    app = Application.query.filter_by(tracking_code=code).first()
    if app is None or (app.candidate.email or "").lower() != email:
        return err("No application matches that tracking code and email", 404)
    # Candidates see stage progress only — scores and evaluations stay internal (advisory, HR-only).
    stage_keys = [k for k, _ in PUBLIC_STAGES]
    current = app.status
    if current in ("hold",):
        current = "evaluated"
    idx = stage_keys.index(current) if current in stage_keys else (1 if current == "failed" else 2)
    return jsonify(
        tracking_code=app.tracking_code, candidate_name=app.candidate.name, job_title=app.job.title,
        job_code=app.job.code, submitted_at=app.submitted_at.isoformat() + "Z",
        closed=app.status == "rejected", needs_attention=app.status == "failed",
        message=("Thank you for your interest. The hiring team has decided not to move forward at this time."
                 if app.status == "rejected" else
                 "We could not read your resume file. Please re-apply with a text-based PDF or DOCX."
                 if app.status == "failed" else
                 "Your application is progressing. You will be contacted by the hiring team."),
        stages=[{"key": k, "label": lbl, "state": "done" if i < idx else "current" if i == idx else "upcoming"}
                for i, (k, lbl) in enumerate(PUBLIC_STAGES)],
    )
