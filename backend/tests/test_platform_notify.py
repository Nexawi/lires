"""v2: in-app notifications, SMTP/outbox mailer and calendar invites."""
import time
from datetime import datetime

import pytest

from app.extensions import db
from app.models import EmailOutbox, Notification, User

from tests.conftest import build_app, teardown, token


@pytest.fixture()
def fresh(tmp_path):
    c = build_app(tmp_path)
    yield c
    teardown(c)


def test_outbox_logged_without_smtp(client):
    from app.services.mailer import queue_email
    with client.app.app_context():
        row = queue_email("someone@example.bh", "Hello", "Body text")
        assert db.session.get(EmailOutbox, row.email_id).status == "logged"


def test_smtp_failure_does_not_break_request(fresh):
    fresh.app.config.update(SMTP_HOST="127.0.0.1", SMTP_PORT=9, SMTP_TIMEOUT=1)
    t0 = time.time()
    r = fresh.post("/api/auth/forgot-password", json={"email": "candidate2@lires.bh"})
    assert r.status_code == 200 and time.time() - t0 < 3
    with fresh.app.app_context():
        row = EmailOutbox.query.filter_by(to_email="candidate2@lires.bh").order_by(EmailOutbox.email_id.desc()).first()
        assert row.status == "failed" and row.error and "Error" in row.error


class FakeSMTP:
    sent = []

    def __init__(self, host, port, timeout=None):
        self.host = host

    def starttls(self):
        pass

    def login(self, u, p):
        pass

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)

    def quit(self):
        pass


def test_smtp_sends_multipart_with_ics(fresh, monkeypatch):
    import smtplib
    from zoneinfo import ZoneInfo
    from app.services.mailer import build_ics, queue_email
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    fresh.app.config.update(SMTP_HOST="smtp.example.bh", SMTP_USER="u", SMTP_PASSWORD="p")
    start = datetime(2026, 12, 5, 10, 0, tzinfo=ZoneInfo("Asia/Bahrain")).astimezone(ZoneInfo("UTC")).replace(tzinfo=None)
    ics = build_ics("interview-1@lires", start, 45, "Interview", "Manama", "Bring CV", "hr@x.bh", "c@x.bh")
    assert "BEGIN:VCALENDAR" in ics and "DTSTART:20261205T070000Z" in ics and "\r\n" in ics
    with fresh.app.app_context():
        row = queue_email("c@x.bh", "Interview", "Text", "<p>Text</p>", ics=ics)
        assert db.session.get(EmailOutbox, row.email_id).status == "sent"
    msg = FakeSMTP.sent[-1]
    types = [p.get_content_type() for p in msg.walk()]
    assert "text/calendar" in types and "text/plain" in types and "text/html" in types


def test_build_ics_cancel():
    from app.services.mailer import build_ics
    ics = build_ics("u@lires", datetime(2026, 12, 5, 7), 30, "X", "Y", "Z", "a@b.c", "d@e.f", method="CANCEL",
                    sequence=2)
    assert "METHOD:CANCEL" in ics and "STATUS:CANCELLED" in ics and "SEQUENCE:2" in ics


def test_notify_writes_rows_and_respects_email_pref(fresh):
    from app.services.notify import notify
    with fresh.app.app_context():
        a = User.query.filter_by(email="candidate@lires.bh").one()
        b = User.query.filter_by(email="candidate2@lires.bh").one()
        b.notify_email = False
        db.session.commit()
        before = EmailOutbox.query.count()
        notify([a, b], "test", "Hello", "Body", "/me")
        assert Notification.query.filter_by(type="test").count() == 2
        assert EmailOutbox.query.count() == before + 1  # b opted out of email


def test_notifications_api_is_per_user(fresh):
    from app.services.notify import notify
    with fresh.app.app_context():
        a = User.query.filter_by(email="candidate@lires.bh").one()
        b = User.query.filter_by(email="candidate2@lires.bh").one()
        notify([a], "t", "For A", "x", "/me", email=False)
        notify([b], "t", "For B", "x", "/me", email=False)
    ha, hb = token(fresh, "candidate@lires.bh"), token(fresh, "candidate2@lires.bh")
    ta = {n["title"] for n in fresh.get("/api/notifications", headers=ha).json["items"]}
    assert "For A" in ta and "For B" not in ta
    assert fresh.get("/api/notifications/unread-count", headers=hb).json["unread"] >= 1
    r = fresh.post("/api/notifications/read", json={"all": True}, headers=hb)
    assert r.json["unread"] == 0
    # marking someone else's notification ids does nothing
    nid = fresh.get("/api/notifications", headers=ha).json["items"][0]["notification_id"]
    fresh.post("/api/notifications/read", json={"ids": [nid]}, headers=hb)
    assert fresh.get("/api/notifications/unread-count", headers=ha).json["unread"] >= 1
