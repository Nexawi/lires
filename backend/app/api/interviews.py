"""Interview scheduling (v2, design §5.7). Company staff schedule; the candidate confirms or asks for another time.
Times are sent with a timezone offset and stored as naive UTC; responses always end in 'Z'."""
from __future__ import annotations

from datetime import datetime, timezone

from flask import Blueprint, abort, jsonify, request
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import ACTIVE_INTERVIEW, INTERVIEW_MODES, Application, Interview, utcnow
from ..services.audit import audit
from ..services.events import record_event
from .common import STAFF, err, get_scoped_or_404, roles, scope_company

bp = Blueprint("interviews", __name__)

SCHEDULABLE = ("evaluated", "shortlisted", "hold", "interview")


def parse_when(raw) -> datetime:
    """ISO-8601 with an explicit offset → naive UTC. A time without an offset is ambiguous: refuse it."""
    if not isinstance(raw, str) or not raw.strip():
        abort(400, description="Choose a date and time for the interview")
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
    except ValueError:
        abort(400, description="Invalid date/time")
    if dt.tzinfo is None:
        abort(400, description="Include a timezone offset in the interview time (e.g. +03:00)")
    dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    if dt <= utcnow():
        abort(400, description="The interview time must be in the future")
    return dt


def _apply_fields(iv: Interview, b: dict, creating: bool):
    if creating or "scheduled_at" in b:
        iv.scheduled_at = parse_when(b.get("scheduled_at"))
    if creating or "duration_min" in b:
        try:
            dur = int(b.get("duration_min") or 45)
        except (TypeError, ValueError):
            abort(400, description="Duration must be a number of minutes")
        if not 15 <= dur <= 480:
            abort(400, description="Duration must be between 15 and 480 minutes")
        iv.duration_min = dur
    if creating or "mode" in b:
        mode = b.get("mode") or "onsite"
        if mode not in INTERVIEW_MODES:
            abort(400, description="Mode must be onsite, online or phone")
        iv.mode = mode
    for f, n in (("location", 255), ("meeting_link", 400), ("interviewers", 255)):
        if creating or f in b:
            setattr(iv, f, (str(b.get(f) or "").strip()[:n]) or None)
    if creating or "notes_to_candidate" in b:
        iv.notes_to_candidate = (str(b.get("notes_to_candidate") or "").strip()[:2000]) or None
    if iv.mode == "onsite" and not iv.location:
        abort(400, description="Add the interview location for an on-site interview")
    if iv.mode == "online" and not (iv.meeting_link or "").startswith("https://"):
        abort(400, description="Add a secure meeting link (https://) for an online interview")


@bp.post("/applications/<int:aid>/interviews")
@roles(*STAFF)
def schedule(aid):
    app = get_scoped_or_404(Application, aid)
    if app.status not in SCHEDULABLE or app.hold_status == "withdrawn":
        return err("Interviews can't be scheduled at this stage of the application", 409)
    if any(i.status in ACTIVE_INTERVIEW for i in app.interviews):
        return err("This application already has an active interview. Reschedule or cancel it instead.", 409)
    b = request.get_json(silent=True) or {}
    iv = Interview(application_id=app.application_id, created_by=current_user.user_id, status="scheduled")
    _apply_fields(iv, b, creating=True)
    db.session.add(iv)
    if app.status != "interview":
        app.status = "interview"
        record_event(app, "interview", current_user.user_id)
    db.session.commit()
    audit("interview.scheduled", "interview", iv.interview_id, current_user.user_id, application_id=aid)
    from ..services.notify import on_interview
    on_interview(iv, "scheduled")
    return jsonify(interview=iv.to_dict()), 201


@bp.put("/interviews/<int:ivid>")
@roles(*STAFF)
def reschedule(ivid):
    iv = get_scoped_or_404(Interview, ivid)
    if iv.status not in ACTIVE_INTERVIEW:
        return err("This interview is closed. Schedule a new one instead.", 409)
    _apply_fields(iv, request.get_json(silent=True) or {}, creating=False)
    iv.status, iv.sequence, iv.candidate_response = "scheduled", (iv.sequence or 0) + 1, None
    db.session.commit()
    audit("interview.rescheduled", "interview", ivid, current_user.user_id)
    from ..services.notify import on_interview
    on_interview(iv, "rescheduled")
    return jsonify(interview=iv.to_dict())


@bp.post("/interviews/<int:ivid>/cancel")
@roles(*STAFF)
def cancel(ivid):
    iv = get_scoped_or_404(Interview, ivid)
    if iv.status not in ACTIVE_INTERVIEW:
        return err("This interview is already closed", 409)
    iv.status, iv.sequence = "cancelled", (iv.sequence or 0) + 1
    db.session.commit()
    audit("interview.cancelled", "interview", ivid, current_user.user_id,
          reason=str((request.get_json(silent=True) or {}).get("reason") or "")[:200])
    from ..services.notify import on_interview
    on_interview(iv, "cancelled")
    return jsonify(interview=iv.to_dict())


@bp.post("/interviews/<int:ivid>/complete")
@roles(*STAFF)
def complete(ivid):
    iv = get_scoped_or_404(Interview, ivid)
    if iv.status not in ACTIVE_INTERVIEW:
        return err("This interview is already closed", 409)
    iv.status = "completed"
    db.session.commit()
    audit("interview.completed", "interview", ivid, current_user.user_id)
    return jsonify(interview=iv.to_dict())


@bp.post("/interviews/<int:ivid>/confirm")
@roles(*STAFF)
def staff_confirm(ivid):
    """Only for applicants without an account (company-uploaded CVs): the company records their confirmation."""
    iv = get_scoped_or_404(Interview, ivid)
    if iv.application.candidate.user_id is not None:
        return err("This candidate confirms the interview themselves in LIRES", 409)
    if iv.status not in ("scheduled", "reschedule_requested"):
        return err("This interview can't be confirmed now", 409)
    iv.status = "confirmed"
    db.session.commit()
    audit("interview.confirmed", "interview", ivid, current_user.user_id)
    return jsonify(interview=iv.to_dict())


@bp.get("/interviews")
@roles(*STAFF)
def list_interviews():
    when = request.args.get("when", "upcoming")
    q = scope_company(Interview.query, Interview)
    now = utcnow()
    if when == "upcoming":
        q = q.filter(Interview.scheduled_at >= now, Interview.status.in_(ACTIVE_INTERVIEW)) \
            .order_by(Interview.scheduled_at.asc())
    elif when == "past":
        q = q.filter(db.or_(Interview.scheduled_at < now, Interview.status.notin_(ACTIVE_INTERVIEW))) \
            .order_by(Interview.scheduled_at.desc())
    else:
        q = q.order_by(Interview.scheduled_at.desc())
    return jsonify(items=[i.to_dict() for i in q.limit(500).all()])
