"""What a candidate may see about their own applications and profile (v2).

Built from explicit allow-lists, never from `to_dict()`, so a field added for HR later cannot leak to candidates.
Never included: rank, batch size, cost-to-ability ratio, salary used, recommendation, HR notes, generated
interview questions, benchmark data or anything about other candidates (design §5.8).
"""
from __future__ import annotations

from ..models import ACTIVE_INTERVIEW, Application, Candidate, iso, utcnow
from .events import STAGE_LABELS

PUBLIC_STAGE_ORDER = ["received", "processing", "evaluated", "shortlisted", "interview", "hired"]


def _stage(app: Application) -> str:
    st = app.hold_status if app.status == "processing" and app.hold_status else app.status
    if st in ("processing", "received") and app.evaluated_at:
        st = "evaluated"  # a re-score in progress must not move the candidate backwards
    return st


def interview_view(iv) -> dict:
    return {"interview_id": iv.interview_id, "scheduled_at": iso(iv.scheduled_at), "duration_min": iv.duration_min,
            "mode": iv.mode, "location": iv.location, "meeting_link": iv.meeting_link,
            "interviewers": iv.interviewers, "notes_to_candidate": iv.notes_to_candidate, "status": iv.status,
            "candidate_response": iv.candidate_response,
            # nothing to reply to once the interview time has gone by (the API refuses it too)
            "can_respond": iv.status in ("scheduled", "reschedule_requested")
            and (iv.scheduled_at is None or iv.scheduled_at > utcnow())}


def candidate_application_view(app: Application, detail: bool = False) -> dict:
    job = app.job
    stage = _stage(app)
    ev = app.evaluation_json or {}
    d = {
        "application_id": app.application_id,
        "job": {"job_id": job.job_id, "title": job.title, "code": job.code, "location": job.location,
                "employment_type": job.employment_type, "company_name": job.company.name if job.company else None,
                "threshold": job.threshold},
        "status": stage, "stage_label": STAGE_LABELS.get(stage, stage.title()),
        "submitted_at": iso(app.submitted_at), "evaluated_at": iso(app.evaluated_at), "cv_version": app.cv_version,
        "score": app.suitability_score, "tier": ev.get("tier"),
        "timeline": [e.to_dict() for e in app.events],
        "interviews": [interview_view(i) for i in app.interviews if i.status != "cancelled" or detail],
        "withdrawn": stage == "withdrawn",
        "can_withdraw": stage not in ("withdrawn", "rejected", "hired"),
        "can_reapply": stage == "withdrawn" and not app.finalized and job.status == "open",
        "active_interview": next((interview_view(i) for i in app.interviews if i.status in ACTIVE_INTERVIEW), None),
    }
    if detail:
        d["criteria"] = [{"name": c.get("name"), "weight": c.get("weight"), "score": c.get("score"),
                          "evidence": c.get("evidence")} for c in ev.get("criteria", [])]
        d["strengths"] = [{"title": s.get("title"), "detail": s.get("detail")} for s in ev.get("strengths", [])]
        d["gaps"] = [{"skill": g.get("skill"), "impact": g.get("impact"), "detail": g.get("detail")}
                     for g in ev.get("gaps", [])]
        d["summary"] = ev.get("summary")
        d["job"].update({"description": job.description, "requirements": job.requirements})
    return d


def completeness(cand: Candidate) -> int:
    checks = [bool(cand.name), bool(cand.phone), bool(cand.location), bool(cand.expected_salary),
              bool(cand.resume_path), cand.parse_cv_version is not None and cand.parse_cv_version == cand.cv_version,
              bool(cand.user and cand.user.email_verified)]
    return round(100 * sum(checks) / len(checks))


def profile_view(cand: Candidate) -> dict:
    p = cand.parsed_data_json or {}
    parsed = cand.parse_cv_version is not None
    return {
        "candidate_id": cand.candidate_id, "name": cand.name, "email": cand.email, "phone": cand.phone,
        "location": cand.location, "expected_salary": cand.expected_salary,
        "notify_email": cand.user.notify_email if cand.user else True,
        "email_verified": cand.user.email_verified if cand.user else False,
        "cv": {"filename": cand.resume_filename, "uploaded_at": iso(cand.cv_uploaded_at), "version": cand.cv_version,
               "parsed": parsed and cand.parse_cv_version == cand.cv_version},
        "parsed": {
            "current_title": cand.current_title, "years_experience": cand.years_experience,
            "education": cand.education, "highest_education_level": p.get("highest_education_level"),
            "skills": [{"skill_name": s.skill_name, "proficiency_level": s.proficiency_level}
                       for s in sorted(cand.skills, key=lambda s: -(s.proficiency_level or 0))],
            "parsed_at": iso(cand.parsed_at),
        } if parsed else None,
        "completeness": completeness(cand),
    }
