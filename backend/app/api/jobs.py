"""Job postings & evaluation rubrics (FR-03, UC-02, Report §5.2.2)."""
import re
from datetime import datetime

from flask import Blueprint, jsonify, request
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import Application, JobPosting
from ..services.audit import audit
from ..services.llm_engine import EDU_LEVELS
from ..services.pipeline import submit
from .common import ANY, MANAGERS, err, get_or_404, roles

bp = Blueprint("jobs", __name__)

DEFAULT_RUBRIC = [
    {"name": "Core Technical Skills", "weight": 40, "type": "skills", "keywords": [], "description": ""},
    {"name": "Relevant Experience", "weight": 30, "type": "experience", "keywords": [], "description": ""},
    {"name": "Education & Certifications", "weight": 15, "type": "education", "keywords": [], "description": ""},
    {"name": "Soft Skills & Leadership", "weight": 15, "type": "soft",
     "keywords": ["Leadership", "Communication", "Agile/Scrum"], "description": ""},
]


def validate_criteria(criteria) -> tuple[list | None, str | None]:
    if not isinstance(criteria, list) or not criteria:
        return None, "At least one evaluation criterion is required"
    out, names = [], set()
    for c in criteria:
        name = str(c.get("name") or "").strip()
        if not name:
            return None, "Every criterion needs a name"
        if name.lower() in names:
            return None, f"Duplicate criterion '{name}'"
        names.add(name.lower())
        try:
            w = float(c.get("weight"))
        except (TypeError, ValueError):
            return None, f"Weight for '{name}' must be a number"
        if w <= 0:
            return None, f"Weight for '{name}' must be positive"
        kws = c.get("keywords") or []
        if isinstance(kws, str):
            kws = [k.strip() for k in kws.split(",")]
        out.append({"name": name, "weight": round(w, 2), "type": c.get("type") or None,
                    "keywords": [k for k in (str(x).strip() for x in kws) if k][:25],
                    "description": str(c.get("description") or "")[:500]})
    total = sum(c["weight"] for c in out)
    if abs(total - 100) > 0.5:
        return None, f"Criterion weights must total 100% (currently {total:g}%)"
    return out, None


def _next_code(dept: str | None) -> str:
    prefix = re.sub(r"[^A-Z]", "", (dept or "GEN").upper())[:3] or "GEN"
    year = datetime.utcnow().year
    n = JobPosting.query.filter(JobPosting.code.like(f"{prefix}-{year}-%")).count() + 1
    code = f"{prefix}-{year}-{n:03d}"
    while JobPosting.query.filter_by(code=code).first():
        n += 1
        code = f"{prefix}-{year}-{n:03d}"
    return code


def _apply(job: JobPosting, b: dict):
    for f in ("title", "department", "location", "employment_type", "description", "requirements", "status"):
        if f in b and b[f] is not None:
            setattr(job, f, str(b[f]).strip())
    for f in ("min_experience", "salary_min", "salary_max", "threshold"):
        if f in b:
            setattr(job, f, float(b[f]) if b[f] not in (None, "") else None)
    if "education_level" in b and b["education_level"] in EDU_LEVELS:
        job.education_level = b["education_level"]


@bp.get("/jobs")
@roles(*ANY)
def list_jobs():
    q = JobPosting.query
    if request.args.get("status"):
        q = q.filter(JobPosting.status == request.args["status"])
    if request.args.get("q"):
        like = f"%{request.args['q']}%"
        q = q.filter(db.or_(JobPosting.title.ilike(like), JobPosting.code.ilike(like),
                            JobPosting.department.ilike(like)))
    jobs = q.order_by(JobPosting.created_at.desc()).all()
    return jsonify(jobs=[j.to_dict() for j in jobs], default_rubric=DEFAULT_RUBRIC)


@bp.get("/jobs/<int:jid>")
@roles(*ANY)
def get_job(jid):
    return jsonify(job=get_or_404(JobPosting, jid).to_dict())


@bp.post("/jobs")
@roles(*MANAGERS)
def create_job():
    b = request.get_json(silent=True) or {}
    if not (b.get("title") or "").strip():
        return err("Job title is required")
    criteria, e = validate_criteria(b.get("criteria") or DEFAULT_RUBRIC)
    if e:
        return err(e)
    code = (b.get("code") or "").strip().upper() or _next_code(b.get("department"))
    if JobPosting.query.filter_by(code=code).first():
        return err(f"Requisition code {code} already exists", 409)
    job = JobPosting(code=code, criteria_json=criteria, created_by=current_user.user_id)
    _apply(job, {**{"status": "open"}, **b})
    db.session.add(job)
    db.session.commit()
    audit("job.created", "job", job.job_id, current_user.user_id, code=code)
    return jsonify(job=job.to_dict()), 201


@bp.put("/jobs/<int:jid>")
@roles(*MANAGERS)
def update_job(jid):
    job = get_or_404(JobPosting, jid)
    b = request.get_json(silent=True) or {}
    if "criteria" in b:
        if job.rubric_locked and b["criteria"] != job.criteria_json:
            return err("Rubric is locked for consistent evaluation. Unlock it first.", 409)
        criteria, e = validate_criteria(b["criteria"])
        if e:
            return err(e)
        job.criteria_json = criteria
    _apply(job, b)
    db.session.commit()
    audit("job.updated", "job", job.job_id, current_user.user_id, fields=list(b.keys()))
    return jsonify(job=job.to_dict())


@bp.post("/jobs/<int:jid>/lock")
@roles(*MANAGERS)
def lock_rubric(jid):
    job = get_or_404(JobPosting, jid)
    job.rubric_locked = bool((request.get_json(silent=True) or {}).get("locked", True))
    db.session.commit()
    audit("job.rubric_lock", "job", job.job_id, current_user.user_id, locked=job.rubric_locked)
    return jsonify(job=job.to_dict())


@bp.delete("/jobs/<int:jid>")
@roles(*MANAGERS)
def delete_job(jid):
    job = get_or_404(JobPosting, jid)
    if job.applications and request.args.get("force") != "1":
        job.status = "closed"
        db.session.commit()
        audit("job.closed", "job", job.job_id, current_user.user_id)
        return jsonify(job=job.to_dict(), closed=True)
    audit("job.deleted", "job", job.job_id, current_user.user_id, code=job.code, commit=False)
    db.session.delete(job)
    db.session.commit()
    return jsonify(deleted=True)


@bp.post("/jobs/<int:jid>/rescore")
@roles(*MANAGERS)
def rescore(jid):
    """Re-run the LLM evaluation for the whole batch (e.g. after a rubric change)."""
    job = get_or_404(JobPosting, jid)
    ids = [a.application_id for a in job.applications if not a.finalized and a.status != "processing"]
    for a in job.applications:
        if a.application_id in ids:
            a.status, a.stage_note = "processing", "Queued for re-scoring"
    db.session.commit()
    audit("job.rescore", "job", job.job_id, current_user.user_id, count=len(ids))
    submit(ids)
    return jsonify(queued=len(ids), skipped_finalized=sum(1 for a in job.applications if a.finalized))


@bp.post("/jobs/suggest-criteria")
@roles(*MANAGERS)
def suggest_criteria():
    """Suggest rubric keywords from a free-text job description using the skills catalog."""
    from ..services.skills_catalog import SOFT_SKILLS, find_skills
    text = (request.get_json(silent=True) or {}).get("text", "")
    found = sorted(find_skills(text).items(), key=lambda kv: -kv[1])
    tech = [s for s, _ in found if s not in SOFT_SKILLS]
    soft = [s for s, _ in found if s in SOFT_SKILLS] or ["Communication", "Leadership"]
    half = max(1, len(tech) // 2)
    rubric = [
        {"name": "Primary Technical Stack", "weight": 35, "type": "skills", "keywords": tech[:half] or ["Python"],
         "description": "Core technologies explicitly required by the role."},
        {"name": "Supporting Technologies", "weight": 20, "type": "skills", "keywords": tech[half:half + 6],
         "description": "Secondary tools and platforms."},
        {"name": "Relevant Experience", "weight": 25, "type": "experience", "keywords": [],
         "description": "Years and relevance of professional experience."},
        {"name": "Education & Certifications", "weight": 10, "type": "education", "keywords": [],
         "description": "Degree level and certifications."},
        {"name": "Soft Skills & Leadership", "weight": 10, "type": "soft", "keywords": soft[:4],
         "description": "Communication, collaboration and leadership evidence."},
    ]
    return jsonify(criteria=rubric, detected=[s for s, _ in found])


@bp.get("/jobs/<int:jid>/applications/count")
@roles(*ANY)
def app_count(jid):
    return jsonify(count=Application.query.filter_by(job_id=jid).count())
