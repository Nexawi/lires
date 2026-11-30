"""Email delivery (v2). Every message is written to `email_outbox` first, then delivered in the background.

• SMTP configured (SMTP_HOST) → sent with smtplib; status `sent` or `failed` (+ short error class name).
• Not configured → status `logged`: the admin Email Outbox page shows it, which is how a demo proves delivery.
Sending never raises into the request that triggered it.
"""
from __future__ import annotations

import logging
import smtplib
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import make_msgid

from flask import current_app

from ..extensions import db
from ..models import EmailOutbox, utcnow

log = logging.getLogger("lires.mailer")


def queue_email(to_email: str, subject: str, text: str, html: str | None = None, ics: str | None = None,
                to_user_id: int | None = None, related: tuple[str, int] | None = None) -> EmailOutbox | None:
    try:
        row = EmailOutbox(to_email=to_email[:160], subject=subject[:255], body_text=text, body_html=html, ics=ics,
                          to_user_id=to_user_id, status="queued",
                          related_entity=related[0] if related else None, related_id=related[1] if related else None)
        db.session.add(row)
        db.session.commit()
    except Exception:  # noqa: BLE001 — email must never break the caller
        log.exception("could not queue email")
        db.session.rollback()
        return None
    app = current_app._get_current_object()
    if not app.config.get("SMTP_HOST"):
        row.status = "logged"
        db.session.commit()
        return row
    if not app.config["ASYNC_PROCESSING"]:
        deliver(row.email_id)
        return row
    app.extensions["lires"]["mail_executor"].submit(_deliver_in_context, app, row.email_id)
    return row


def _deliver_in_context(app, email_id):
    with app.app_context():
        try:
            deliver(email_id)
        finally:
            db.session.remove()


def deliver(email_id: int) -> None:
    row = db.session.get(EmailOutbox, email_id)
    if row is None or row.status in ("sent", "logged"):
        return
    cfg = current_app.config
    if not cfg.get("SMTP_HOST"):
        row.status = "logged"
        db.session.commit()
        return
    try:
        msg = EmailMessage()
        msg["Subject"], msg["From"], msg["To"] = row.subject, cfg["MAIL_FROM"], row.to_email
        msg["Message-ID"] = make_msgid(domain="lires.local")
        msg.set_content(row.body_text)
        if row.body_html:
            msg.add_alternative(row.body_html, subtype="html")
        if row.ics:
            method = "CANCEL" if "METHOD:CANCEL" in row.ics else "REQUEST"
            msg.add_attachment(row.ics.encode(), maintype="text", subtype="calendar", filename="invite.ics",
                               params={"method": method})
        smtp = smtplib.SMTP(cfg["SMTP_HOST"], int(cfg["SMTP_PORT"]), timeout=int(cfg["SMTP_TIMEOUT"]))
        try:
            if cfg.get("SMTP_TLS"):
                smtp.starttls()
            if cfg.get("SMTP_USER"):
                smtp.login(cfg["SMTP_USER"], cfg["SMTP_PASSWORD"])
            smtp.send_message(msg)
        finally:
            try:
                smtp.quit()
            except Exception:  # noqa: BLE001
                pass
        row.status, row.sent_at, row.error = "sent", utcnow(), None
    except Exception as exc:  # noqa: BLE001 — never store str(exc): it can echo addresses or credentials
        row.status, row.error = "failed", exc.__class__.__name__[:200]
        log.warning("email %s failed: %s", email_id, exc.__class__.__name__)
    db.session.commit()


def _ics_escape(v: str) -> str:
    return (v or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(line: str) -> str:
    """RFC 5545 §3.1: lines longer than 75 octets are folded."""
    out, b = [], line.encode()
    while len(b) > 75:
        cut = 75
        while (b[cut] & 0xC0) == 0x80:  # don't split a UTF-8 character
            cut -= 1
        out.append(b[:cut].decode())
        b = b" " + b[cut:]
    out.append(b.decode())
    return "\r\n".join(out)


def build_ics(uid: str, start_utc: datetime, duration_min: int, summary: str, location: str, description: str,
              organizer_email: str, attendee_email: str, method: str = "REQUEST", sequence: int = 0) -> str:
    fmt = "%Y%m%dT%H%M%SZ"
    end = start_utc + timedelta(minutes=duration_min)
    lines = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LIRES//Interview Scheduling//EN", f"METHOD:{method}",
        "BEGIN:VEVENT", f"UID:{uid}", f"SEQUENCE:{sequence}", f"DTSTAMP:{utcnow().strftime(fmt)}",
        f"DTSTART:{start_utc.strftime(fmt)}", f"DTEND:{end.strftime(fmt)}",
        f"SUMMARY:{_ics_escape(summary)}", f"LOCATION:{_ics_escape(location)}",
        f"DESCRIPTION:{_ics_escape(description)}", f"ORGANIZER:mailto:{organizer_email}",
        f"ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:{attendee_email}",
        f"STATUS:{'CANCELLED' if method == 'CANCEL' else 'CONFIRMED'}", "END:VEVENT", "END:VCALENDAR",
    ]
    return "\r\n".join(_fold(l) for l in lines) + "\r\n"
