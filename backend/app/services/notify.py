"""Notifications (v2): one in-app row per user, plus an email when the user wants email.

All message wording lives here so the candidate- and company-facing text is consistent. Nothing in this
module raises into the caller: a broken notification must never fail an application, a stage change or
an interview booking.
"""
from __future__ import annotations

import html
import logging

from flask import current_app

from ..extensions import db
from ..models import Notification, User
from .mailer import build_ics, queue_email

log = logging.getLogger("lires.notify")


# ------------------------------------------------------------------------------------------ core
def _email_html(title: str, body: str, link_url: str | None) -> str:
    btn = (f'<p><a href="{html.escape(link_url)}" style="background:#4f46e5;color:#fff;padding:10px 18px;'
           f'border-radius:6px;text-decoration:none">Open LIRES</a></p>') if link_url else ""
    paras = "".join(f"<p>{html.escape(p)}</p>" for p in body.split("\n") if p.strip())
    return (f'<div style="font-family:Arial,sans-serif;max-width:560px;color:#111">'
            f'<h2 style="color:#312e81">{html.escape(title)}</h2>{paras}{btn}'
            f'<hr><p style="font-size:12px;color:#666">LIRES — LLM-Based Intelligent Recruitment Evaluation System. '
            f'You can turn off email notifications in your profile.</p></div>')


def _url(link: str | None) -> str | None:
    if not link:
        return None
    return current_app.config.get("APP_BASE_URL", "").rstrip("/") + link


def notify(users: list[User], type: str, title: str, body: str, link: str | None, email: bool = True,
           ics: str | None = None, related: tuple[str, int] | None = None) -> None:
    try:
        seen = set()
        for u in users:
            if u is None or u.user_id in seen or not u.is_active:
                continue
            seen.add(u.user_id)
            db.session.add(Notification(user_id=u.user_id, type=type, title=title[:200], body=body, link=link,
                                        related_entity=related[0] if related else None,
                                        related_id=related[1] if related else None))
        db.session.commit()
        if email:
            for uid in seen:
                u = db.session.get(User, uid)
                if u.notify_email:
                    url = _url(link)
                    text = body + (f"\n\nOpen LIRES: {url}" if url else "")
                    queue_email(u.email, title, text, _email_html(title, body, url), ics=ics, to_user_id=u.user_id,
                                related=related)
    except Exception:  # noqa: BLE001
        log.exception("notification %s failed", type)
        db.session.rollback()


def send_email_to_user(user: User, subject: str, text: str, link_url: str | None = None) -> None:
    """Account emails (verification, password reset): no in-app row, always sent regardless of preference."""
    queue_email(user.email, subject, text + (f"\n\n{link_url}" if link_url else ""),
                _email_html(subject, text, link_url), to_user_id=user.user_id)


def company_staff(company_id: int) -> list[User]:
    return User.query.filter(User.company_id == company_id, User.role.in_(("manager", "recruiter")),
                             User.is_active.is_(True)).all()


def admins() -> list[User]:
    return User.query.filter(User.role == "admin", User.is_active.is_(True)).all()


# ------------------------------------------------------------------------------------------ templates
def _safe(fn):
    """Templates run after the business change is committed: log and swallow, never fail the request."""
    import functools

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception:  # noqa: BLE001
            log.exception("notification template %s failed", fn.__name__)
            db.session.rollback()
    return wrapper


def _candidate_user(app):
    return app.candidate.user if app.candidate and app.candidate.user_id else None


@_safe
def on_applied(app) -> None:
    job, cand = app.job, app.candidate
    u = _candidate_user(app)
    if u:
        notify([u], "application.received", f"Application received — {job.title}",
               f"Thanks for applying to {job.title} at {job.company.name}. Our AI screening will review your CV "
               f"against the role's criteria shortly, and you can follow every step in LIRES.",
               f"/me/applications/{app.application_id}", related=("application", app.application_id))
    notify(company_staff(job.company_id), "application.new", f"New applicant for {job.title}",
           f"{cand.name} applied for {job.title} ({job.code}). The AI evaluation is running now.",
           f"/candidates/{cand.candidate_id}", related=("application", app.application_id))


@_safe
def on_evaluated(app, first_time: bool = True) -> None:
    job, cand = app.job, app.candidate
    rec = (app.evaluation_json or {}).get("recommendation") or {}
    verdict = rec.get("verdict") or "Evaluated"
    notify(company_staff(job.company_id), "application.scored",
           f"{cand.name} scored {app.suitability_score:g} — {verdict}",
           f"{cand.name}'s application for {job.title} was evaluated: suitability {app.suitability_score:g}/100, "
           f"ranked #{app.rank} in this job. Recommendation: {verdict}.",
           f"/candidates/{cand.candidate_id}", email=first_time, related=("application", app.application_id))
    u = _candidate_user(app)
    if u and first_time:
        notify([u], "application.reviewing", f"Your application for {job.title} is under review",
               f"Your CV has been screened for {job.title} at {job.company.name}. The hiring team is now reviewing "
               f"your application. You can see your score breakdown in LIRES.",
               f"/me/applications/{app.application_id}", related=("application", app.application_id))


@_safe
def on_failed(app) -> None:
    u = _candidate_user(app)
    if u:
        notify([u], "application.failed", "We couldn't read your CV",
               f"We couldn't read the CV you used for {app.job.title}. Please upload a text-based PDF or DOCX "
               f"in your profile, then apply again.", "/me/profile", related=("application", app.application_id))
    notify(company_staff(app.job.company_id), "application.failed",
           f"Evaluation failed for {app.candidate.name}", app.error or "The CV could not be processed.",
           f"/candidates/{app.candidate_id}", email=False, related=("application", app.application_id))


STAGE_MESSAGES = {
    "shortlisted": ("You've been shortlisted for {job}",
                    "Good news: {company} has shortlisted your application for {job}. They may contact you about "
                    "next steps, including an interview."),
    "hold": ("Your application for {job} is on hold",
             "{company} has put your application for {job} on hold for now. We'll let you know when anything changes."),
    "rejected": ("Update on your application for {job}",
                 "Thank you for your interest in {job} at {company}. The hiring team has decided not to move forward "
                 "with your application at this time. We wish you every success in your search."),
    "hired": ("Offer stage for {job}",
              "Congratulations! {company} has moved your application for {job} to the offer stage. The hiring team "
              "will contact you with the details."),
}


@_safe
def on_stage_changed(app, old: str, new: str) -> None:
    if old == new or new not in STAGE_MESSAGES:
        return
    u = _candidate_user(app)
    if not u:
        return  # company-uploaded CVs never get stage emails (no platform consent)
    title, body = STAGE_MESSAGES[new]
    fmt = {"job": app.job.title, "company": app.job.company.name}
    notify([u], f"stage.{new}", title.format(**fmt), body.format(**fmt), f"/me/applications/{app.application_id}",
           related=("application", app.application_id))


# Gulf time zones have no daylight saving, so a fixed offset is exact when the IANA database is missing
# (Windows Python without the `tzdata` package).
_FIXED_OFFSETS = {"Asia/Bahrain": 3, "Asia/Riyadh": 3, "Asia/Kuwait": 3, "Asia/Qatar": 3, "Asia/Baghdad": 3,
                  "Asia/Dubai": 4, "Asia/Muscat": 4, "UTC": 0}


def _display_tz():
    from datetime import timedelta, timezone
    key = current_app.config.get("DISPLAY_TZ", "Asia/Bahrain")
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(key), key.split("/")[-1]
    except Exception:  # noqa: BLE001 — ZoneInfoNotFoundError / missing tzdata
        hours = _FIXED_OFFSETS.get(key, 0)
        return timezone(timedelta(hours=hours)), key.split("/")[-1] if key in _FIXED_OFFSETS else "UTC"


def _fmt_when(iv) -> str:
    from datetime import timezone
    tz, label = _display_tz()
    local = iv.scheduled_at.replace(tzinfo=timezone.utc).astimezone(tz)
    return local.strftime("%A %d %B %Y, %H:%M") + f" ({label} time)"


def _where(iv) -> str:
    if iv.mode == "online":
        return f"Online: {iv.meeting_link}"
    if iv.mode == "phone":
        return "Phone call" + (f" ({iv.location})" if iv.location else "")
    return iv.location or "On-site"


def interview_ics(iv, method: str = "REQUEST") -> str:
    app = iv.application
    to = app.candidate.email or ""
    return build_ics(f"interview-{iv.interview_id}@lires", iv.scheduled_at, iv.duration_min,
                     f"Interview — {app.job.title} at {app.job.company.name}", _where(iv),
                     iv.notes_to_candidate or "", current_app.config.get("MAIL_FROM_ADDRESS", "no-reply@lires.local"),
                     to, method=method, sequence=iv.sequence or 0)


@_safe
def on_interview(iv, action: str) -> None:
    app = iv.application
    job = app.job
    titles = {"scheduled": f"Interview invitation — {job.title}", "rescheduled": f"Interview rescheduled — {job.title}",
              "cancelled": f"Interview cancelled — {job.title}"}
    if action == "cancelled":
        body = f"Your interview for {job.title} at {job.company.name} on {_fmt_when(iv)} has been cancelled."
    else:
        body = (f"{job.company.name} invites you to an interview for {job.title}.\n"
                f"When: {_fmt_when(iv)} · {iv.duration_min} minutes\nWhere: {_where(iv)}"
                + (f"\nWith: {iv.interviewers}" if iv.interviewers else "")
                + (f"\nNotes: {iv.notes_to_candidate}" if iv.notes_to_candidate else "")
                + "\nPlease confirm or request another time in LIRES. A calendar invite is attached.")
    ics = interview_ics(iv, "CANCEL" if action == "cancelled" else "REQUEST")
    u = _candidate_user(app)
    if u:
        notify([u], f"interview.{action}", titles[action], body, f"/me/applications/{app.application_id}",
               ics=ics, related=("interview", iv.interview_id))
    elif app.candidate.email:  # company-uploaded applicant: email only, no account and no confirm link
        text = body.replace("Please confirm or request another time in LIRES. ", "Please reply to the hiring team. ")
        queue_email(app.candidate.email, titles[action], text, _email_html(titles[action], text, None), ics=ics,
                    related=("interview", iv.interview_id))


@_safe
def on_interview_response(iv) -> None:
    app = iv.application
    name, job = app.candidate.name, app.job
    if iv.status == "confirmed":
        title, body = f"{name} confirmed the interview", f"{name} confirmed the interview for {job.title} on {_fmt_when(iv)}."
    else:
        title = f"{name} asked to reschedule"
        body = f"{name} asked for another time for the {job.title} interview ({_fmt_when(iv)}).\nMessage: {iv.candidate_response}"
    notify(company_staff(job.company_id), f"interview.{iv.status}", title, body, "/interviews",
           related=("interview", iv.interview_id))


@_safe
def on_company_status(company) -> None:
    managers = User.query.filter(User.company_id == company.company_id, User.role == "manager").all()
    if company.status == "approved":
        notify(managers, "company.approved", "Your company is approved",
               f"{company.name} has been approved on LIRES. You can now publish jobs and receive applications.",
               "/jobs")
    elif company.status == "suspended":
        notify(managers, "company.suspended", "Your company account is suspended",
               f"{company.name} has been suspended on LIRES. Contact the platform administrator for details.", None)
