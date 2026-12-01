"""Candidate self-service API (v2): profile & CV, job board, applying, tracking, interviews, analytics, erasure.

Rule (design §5.4): storing or replacing a CV never calls the AI — the CV goes to the LLM only when the
candidate applies to a job (and when that application is re-scored).
"""
from __future__ import annotations

from pathlib import Path

from flask import Blueprint, current_app, jsonify, request, send_file
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import (Application, Candidate, Company, EmailOutbox, JobPosting, Notification, cut, utcnow)
from ..services.audit import audit
from ..services.candidate_view import candidate_application_view, profile_view
from ..services.events import record_event
from ..services.pipeline import claim_many, submit
from ..services.storage import delete_file
from .common import CANDIDATE, err, qfloat, rate_limited, roles

bp = Blueprint("me", __name__)

EDITABLE = {"name": 160, "phone": 60, "location": 120}


def _me() -> Candidate:
    cand = Candidate.query.filter_by(user_id=current_user.user_id).first()
    if cand is None:  # a candidate account always has a profile; create it lazily if an old row is missing
        cand = Candidate(user_id=current_user.user_id, name=current_user.name, email=current_user.email,
                         phone=current_user.phone, cv_version=0)
        db.session.add(cand)
        db.session.commit()
    return cand


def _my_app(aid: int) -> Application:
    app = (Application.query.join(Candidate)
           .filter(Application.application_id == aid, Candidate.user_id == current_user.user_id).first())
    if app is None:
        from flask import abort
        abort(404, description="Application not found")
    return app


# ------------------------------------------------------------------ profile & CV
@bp.get("/me/profile")
@roles(*CANDIDATE)
def get_profile():
    return jsonify(profile=profile_view(_me()))


@bp.put("/me/profile")
@roles(*CANDIDATE)
def put_profile():
    cand = _me()
    b = request.get_json(silent=True) or {}
    for key in b:
        if key not in (*EDITABLE, "expected_salary", "notify_email"):
            return err(f"'{key}' can't be edited — upload a new CV to update it.")
    for f, n in EDITABLE.items():
        if f in b:
            val = cut(b[f], n)
            if f == "name" and (not val or len(val) < 2):
                return err("Please provide your full name")
            setattr(cand, f, val)
    if "name" in b:
        current_user.name = cand.name[:120]
    if "phone" in b:
        current_user.phone = cand.phone
    if "expected_salary" in b:
        cand.expected_salary = qfloat("expected_salary", None, b, 150, 20000)
    if "notify_email" in b:
        current_user.notify_email = b["notify_email"] is True or str(b["notify_email"]).lower() == "true"
    db.session.commit()
    audit("candidate.profile_updated", "candidate", cand.candidate_id, current_user.user_id, fields=list(b))
    return jsonify(profile=profile_view(cand))


@bp.post("/me/cv")
@roles(*CANDIDATE)
def upload_cv():
    from ..services.cv import store_cv
    cand = _me()
    problem = store_cv(cand, request.files.get("file"))
    if problem:
        db.session.rollback()
        return err(problem)
    db.session.commit()
    audit("candidate.cv_uploaded", "candidate", cand.candidate_id, current_user.user_id, version=cand.cv_version)
    return jsonify(profile=profile_view(cand))


@bp.get("/me/cv")
@roles(*CANDIDATE)
def download_cv():
    cand = _me()
    if not cand.resume_path or not Path(cand.resume_path).exists():
        return err("No CV on file", 404)
    return send_file(cand.resume_path, as_attachment=True, download_name=cand.resume_filename or "cv")


@bp.delete("/me")
@roles(*CANDIDATE)
def erase_me():
    """Right to erasure (PDPL/GDPR). Erasure wins over finalization (Ebrahim's decision): everything goes.
    The audit trail keeps only ids, counts and report hashes — proof that records existed, without personal data."""
    if not current_user.check_password((request.get_json(silent=True) or {}).get("password") or ""):
        return err("Password is incorrect")
    from ..services.scoring import rerank_job
    user = current_user._get_current_object()
    cand = Candidate.query.filter_by(user_id=user.user_id).first()
    per_company: dict[int, dict] = {}
    jobs: set[int] = set()
    app_ids, iv_ids = [], []
    if cand is not None:
        for a in cand.applications:
            app_ids.append(a.application_id)
            iv_ids += [i.interview_id for i in a.interviews]
            jobs.add(a.job_id)
            row = per_company.setdefault(a.job.company_id, {"applications": 0, "finalized_hashes": []})
            row["applications"] += 1
            if a.finalized and a.report is not None:
                row["finalized_hashes"].append(a.report.content_hash)
        delete_file(cand.resume_path, cand.storage_object)
        cid = cand.candidate_id
        db.session.delete(cand)
    else:
        cid = None
    Notification.query.filter_by(user_id=user.user_id).delete(synchronize_session=False)
    EmailOutbox.query.filter_by(to_user_id=user.user_id).delete(synchronize_session=False)
    # ...and every message to company staff that names them (new applicant, scored, withdrew, interview replies)
    for model in (Notification, EmailOutbox):
        model.query.filter(db.or_(
            db.and_(model.related_entity == "application", model.related_id.in_(app_ids or [-1])),
            db.and_(model.related_entity == "interview", model.related_id.in_(iv_ids or [-1])),
        )).delete(synchronize_session=False)
    uid = user.user_id
    db.session.delete(user)
    db.session.commit()
    for company_id, row in per_company.items() or {None: {"applications": 0, "finalized_hashes": []}}.items():
        audit("account.erased", "candidate", cid, None, company_id=company_id, user_id_erased=uid, **row)
    for j in jobs:
        rerank_job(j)
    return jsonify(deleted=True)


# ------------------------------------------------------------------ job board
def _open_jobs():
    return (JobPosting.query.join(Company, JobPosting.company_id == Company.company_id)
            .filter(JobPosting.status == "open", Company.status == "approved"))


def job_card(j: JobPosting) -> dict:
    return {"job_id": j.job_id, "code": j.code, "title": j.title, "department": j.department,
            "location": j.location, "employment_type": j.employment_type, "description": j.description,
            "requirements": j.requirements, "min_experience": j.min_experience, "education_level": j.education_level,
            "salary_min": j.salary_min, "salary_max": j.salary_max,
            "key_skills": sorted({k for c in j.criteria_json or [] for k in (c.get("keywords") or [])})[:12],
            "company_id": j.company_id, "company_name": j.company.name, "company_location": j.company.location,
            "company_industry": j.company.industry, "posted": j.created_at.isoformat() + "Z"}


@bp.get("/me/jobs")
@roles(*CANDIDATE)
def my_jobs():
    q = _open_jobs()
    a = request.args
    if a.get("q"):
        like = f"%{a['q']}%"
        q = q.filter(db.or_(JobPosting.title.ilike(like), JobPosting.department.ilike(like),
                            JobPosting.description.ilike(like), Company.name.ilike(like)))
    if a.get("location"):
        q = q.filter(JobPosting.location.ilike(f"%{a['location']}%"))
    if a.get("type"):
        q = q.filter(JobPosting.employment_type == a["type"])
    applied = {x.job_id: x for x in _me().applications}
    out = []
    for j in q.order_by(JobPosting.created_at.desc()).all():
        mine = applied.get(j.job_id)
        out.append({**job_card(j), "applied": bool(mine and mine.status != "withdrawn"),
                    "application_id": mine.application_id if mine else None})
    return jsonify(jobs=out)


# ------------------------------------------------------------------ applying & tracking
@bp.post("/me/applications")
@roles(*CANDIDATE)
def apply():
    cfg = current_app.config
    if rate_limited("apply", f"user:{current_user.user_id}", cfg["RATE_LIMIT_APPLY"]):
        return err("You've sent a lot of applications in a short time. Please try again later.", 429)
    if cfg.get("REQUIRE_EMAIL_VERIFICATION", True) and not current_user.email_verified:
        return err("Verify your email before applying. Check your inbox or resend the link from your profile.", 403)
    cand = _me()
    if not cand.resume_path or not cand.resume_text:
        return err("Upload your CV first")
    b = request.get_json(silent=True) or {}
    jid = b.get("job_id") if isinstance(b.get("job_id"), int) else None
    job = _open_jobs().filter(JobPosting.job_id == jid).first() if jid else None
    if job is None:
        return err("This position is not accepting applications")
    if "expected_salary" in b and b["expected_salary"] not in (None, ""):
        cand.expected_salary = qfloat("expected_salary", None, b, 150, 20000)
    existing = Application.query.filter_by(candidate_id=cand.candidate_id, job_id=job.job_id).first()
    if existing is not None:
        if existing.status != "withdrawn" or existing.finalized:
            return err("You have already applied for this role", 409)
        app = existing  # re-apply after withdrawing: same row (one application per person per job)
        app.status, app.hold_status, app.rank = "received", None, None
        app.suitability_score = app.cost_to_ability_ratio = app.salary_used = None
        app.evaluated_at, app.evaluation_json, app.error = None, {}, None
        app.submitted_at, app.stage_note = utcnow(), "Queued"
    else:
        app = Application(candidate_id=cand.candidate_id, job_id=job.job_id, status="received",
                          stage_note="Queued", source="platform")
        db.session.add(app)
    db.session.flush()
    record_event(app, "received", current_user.user_id)
    db.session.commit()
    audit("application.submitted", "application", app.application_id, current_user.user_id,
          company_id=job.company_id, job=job.code)
    from ..services.notify import on_applied
    on_applied(app)
    submit(claim_many([app]))
    db.session.refresh(app)
    return jsonify(application=candidate_application_view(app, detail=True)), 201


@bp.get("/me/applications")
@roles(*CANDIDATE)
def my_applications():
    apps = sorted(_me().applications, key=lambda a: a.submitted_at, reverse=True)
    return jsonify(items=[candidate_application_view(a) for a in apps])


@bp.get("/me/applications/<int:aid>")
@roles(*CANDIDATE)
def my_application(aid):
    return jsonify(application=candidate_application_view(_my_app(aid), detail=True))


@bp.post("/me/applications/<int:aid>/withdraw")
@roles(*CANDIDATE)
def withdraw(aid):
    app = _my_app(aid)
    if app.status in ("withdrawn", "rejected", "hired") or app.hold_status == "withdrawn":
        return err("This application can no longer be withdrawn", 409)
    if app.status == "processing":
        app.hold_status = "withdrawn"  # the running evaluation finishes as withdrawn (pipeline restores it)
    else:
        app.status = "withdrawn"
    app.rank = None
    record_event(app, "withdrawn", current_user.user_id)
    from ..models import ACTIVE_INTERVIEW
    from ..services.notify import company_staff, notify, on_interview
    cancelled = []
    for iv in app.interviews:
        if iv.status in ACTIVE_INTERVIEW and iv.scheduled_at > utcnow():
            iv.status, iv.sequence = "cancelled", (iv.sequence or 0) + 1
            cancelled.append(iv)
    db.session.commit()
    from ..services.scoring import rerank_job
    rerank_job(app.job_id)
    audit("application.withdrawn", "application", aid, current_user.user_id, company_id=app.job.company_id)
    for iv in cancelled:
        on_interview(iv, "cancelled")
    notify(company_staff(app.job.company_id), "application.withdrawn",
           f"{app.candidate.name} withdrew from {app.job.title}",
           f"{app.candidate.name} withdrew their application for {app.job.title} ({app.job.code}).",
           f"/candidates/{app.candidate_id}", email=False, related=("application", aid))
    db.session.refresh(app)
    return jsonify(application=candidate_application_view(app, detail=True))


# ------------------------------------------------------------------ interviews (candidate side)
def _my_interview(ivid: int):
    from ..models import Interview
    iv = (Interview.query.join(Application).join(Candidate)
          .filter(Interview.interview_id == ivid, Candidate.user_id == current_user.user_id).first())
    if iv is None:
        from flask import abort
        abort(404, description="Interview not found")
    return iv


def _interview_passed(iv) -> bool:
    from ..models import utcnow
    return iv.scheduled_at is not None and iv.scheduled_at <= utcnow()


@bp.post("/me/interviews/<int:ivid>/confirm")
@roles(*CANDIDATE)
def confirm_interview(ivid):
    from ..services.candidate_view import interview_view
    from ..services.notify import on_interview_response
    iv = _my_interview(ivid)
    if iv.status not in ("scheduled", "reschedule_requested"):
        return err("This interview can't be confirmed now", 409)
    if _interview_passed(iv):
        return err("This interview time has passed. Please contact the hiring team.", 409)
    iv.status = "confirmed"
    db.session.commit()
    audit("interview.confirmed", "interview", ivid, current_user.user_id, company_id=iv.application.job.company_id)
    on_interview_response(iv)
    return jsonify(interview=interview_view(iv))


@bp.post("/me/interviews/<int:ivid>/reschedule-request")
@roles(*CANDIDATE)
def request_reschedule(ivid):
    from ..services.candidate_view import interview_view
    from ..services.notify import on_interview_response
    iv = _my_interview(ivid)
    msg = str((request.get_json(silent=True) or {}).get("message") or "").strip()
    if not 1 <= len(msg) <= 500:
        return err("Tell the hiring team which times suit you (up to 500 characters)")
    if iv.status != "scheduled":
        return err("You can only ask to reschedule an interview that hasn't been confirmed yet", 409)
    if _interview_passed(iv):
        return err("This interview time has passed. Please contact the hiring team.", 409)
    iv.status, iv.candidate_response = "reschedule_requested", msg
    db.session.commit()
    audit("interview.reschedule_requested", "interview", ivid, current_user.user_id,
          company_id=iv.application.job.company_id)
    on_interview_response(iv)
    return jsonify(interview=interview_view(iv))


@bp.get("/me/analytics")
@roles(*CANDIDATE)
def my_analytics():
    from ..services.analytics import candidate_dashboard
    return jsonify(candidate_dashboard(_me(), current_app.extensions["lires"]["bench"]))
