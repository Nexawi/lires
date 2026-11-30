"""v2 interviews: company schedules, candidate confirms or asks for another time, calendar invites."""
from datetime import timedelta

import pytest

from app.extensions import db
from app.models import Application, Candidate, EmailOutbox, Interview, JobPosting, Notification, User, utcnow

from tests.conftest import build_app, teardown, token

FUTURE = "2027-03-20T10:00:00+03:00"  # 07:00 UTC


@pytest.fixture()
def c(tmp_path):
    cl = build_app(tmp_path)
    yield cl
    teardown(cl)


def candidate2_application(cl):
    h = token(cl, "candidate2@lires.bh")
    with cl.app.app_context():
        jid = JobPosting.query.filter_by(code="BIA-2026-002").one().job_id
    aid = cl.post("/api/me/applications", headers=h, json={"job_id": jid}).json["application"]["application_id"]
    return h, aid


def schedule(cl, aid, **over):
    body = {"scheduled_at": FUTURE, "duration_min": 45, "mode": "onsite", "location": "Bahrain WTC, 21st floor",
            "interviewers": "Dr. Noura", "notes_to_candidate": "Bring your CPR", **over}
    return cl.post(f"/api/applications/{aid}/interviews", headers=token(cl, "manager@lires.bh"), json=body)


def test_schedule_requires_offset_and_future(c):
    _, aid = candidate2_application(c)
    r = schedule(c, aid, scheduled_at="2027-03-20T10:00")
    assert r.status_code == 400 and "timezone" in r.json["error"]
    r = schedule(c, aid, scheduled_at="2020-01-01T10:00:00+03:00")
    assert r.status_code == 400 and "future" in r.json["error"]
    r = schedule(c, aid)
    assert r.status_code == 201, r.json
    assert r.json["interview"]["scheduled_at"] == "2027-03-20T07:00:00Z"


def test_schedule_rules(c):
    gt = token(c, "manager@lires.bh")
    _, aid = candidate2_application(c)
    assert schedule(c, aid, mode="onsite", location="").status_code == 400
    assert schedule(c, aid, mode="online", meeting_link="http://insecure.example").status_code == 400
    assert schedule(c, aid, mode="video").status_code == 400
    assert schedule(c, aid, duration_min=5).status_code == 400
    assert schedule(c, aid, mode="online", meeting_link="https://meet.example/abc").status_code == 201
    r = schedule(c, aid)
    assert r.status_code == 409 and "already" in r.json["error"]
    _, aid2 = None, None
    with c.app.app_context():
        other = Application.query.filter(Application.status == "evaluated",
                                         Application.application_id != aid).join(JobPosting) \
            .filter(JobPosting.code == "BIA-2026-002").first()
        aid2 = other.application_id
    c.patch(f"/api/applications/{aid2}", headers=gt, json={"status": "rejected"})
    r = schedule(c, aid2)
    assert r.status_code == 409 and "stage" in r.json["error"]


def test_schedule_notifies_candidate_with_ics(c):
    h, aid = candidate2_application(c)
    iv = schedule(c, aid).json["interview"]
    with c.app.app_context():
        u = User.query.filter_by(email="candidate2@lires.bh").one()
        n = Notification.query.filter_by(user_id=u.user_id, type="interview.scheduled").one()
        assert "Interview invitation" in n.title
        mail = EmailOutbox.query.filter(EmailOutbox.to_email == u.email, EmailOutbox.ics.isnot(None)).one()
        assert "DTSTART:20270320T070000Z" in mail.ics and f"interview-{iv['interview_id']}@lires" in mail.ics
        assert db.session.get(Application, aid).status == "interview"
    app = c.get(f"/api/me/applications/{aid}", headers=h).json["application"]
    assert app["status"] == "interview" and app["timeline"][-1]["status"] == "interview"
    assert app["active_interview"]["location"] == "Bahrain WTC, 21st floor"


def test_candidate_confirm_and_reschedule_request(c):
    h, aid = candidate2_application(c)
    ivid = schedule(c, aid).json["interview"]["interview_id"]
    r = c.post(f"/api/me/interviews/{ivid}/confirm", headers=h)
    assert r.status_code == 200 and r.json["interview"]["status"] == "confirmed"
    with c.app.app_context():
        assert Notification.query.filter_by(type="interview.confirmed").count() >= 1
    r = c.post(f"/api/me/interviews/{ivid}/reschedule-request", headers=h, json={"message": "Can we do Monday?"})
    assert r.status_code == 409
    gt = token(c, "manager@lires.bh")
    r = c.put(f"/api/interviews/{ivid}", headers=gt, json={"scheduled_at": "2027-03-22T11:00:00+03:00",
                                                           "duration_min": 60, "mode": "phone"})
    assert r.status_code == 200 and r.json["interview"]["status"] == "scheduled"
    with c.app.app_context():
        assert db.session.get(Interview, ivid).sequence == 1
        assert Notification.query.filter_by(type="interview.rescheduled").count() == 1
    assert c.post(f"/api/me/interviews/{ivid}/reschedule-request", headers=h, json={"message": ""}).status_code == 400
    r = c.post(f"/api/me/interviews/{ivid}/reschedule-request", headers=h,
               json={"message": "I have an exam that morning, could we do 2pm?"})
    assert r.status_code == 200 and r.json["interview"]["status"] == "reschedule_requested"
    with c.app.app_context():
        n = Notification.query.filter_by(type="interview.reschedule_requested").first()  # one per company staff member
        assert "exam that morning" in n.body
    listed = c.get("/api/interviews?when=upcoming", headers=gt).json["items"]
    assert any(i["interview_id"] == ivid and i["candidate_response"] for i in listed)


def test_cancel_and_complete(c):
    h, aid = candidate2_application(c)
    gt = token(c, "manager@lires.bh")
    ivid = schedule(c, aid).json["interview"]["interview_id"]
    r = c.post(f"/api/interviews/{ivid}/cancel", headers=gt, json={"reason": "Role filled"})
    assert r.status_code == 200 and r.json["interview"]["status"] == "cancelled"
    with c.app.app_context():
        assert EmailOutbox.query.filter(EmailOutbox.ics.contains("METHOD:CANCEL")).count() == 1
    assert c.put(f"/api/interviews/{ivid}", headers=gt, json={"scheduled_at": FUTURE}).status_code == 409
    assert c.post(f"/api/me/interviews/{ivid}/confirm", headers=h).status_code == 409
    ivid2 = schedule(c, aid).json["interview"]["interview_id"]  # a new one is allowed after cancelling
    assert c.post(f"/api/interviews/{ivid2}/complete", headers=gt).json["interview"]["status"] == "completed"


def test_candidate_cannot_touch_others_interview(c):
    _, aid = candidate2_application(c)
    ivid = schedule(c, aid).json["interview"]["interview_id"]
    other = token(c, "candidate@lires.bh")
    assert c.post(f"/api/me/interviews/{ivid}/confirm", headers=other).status_code == 404
    assert c.put(f"/api/interviews/{ivid}", headers=token(c, "manager@finserve.bh"), json={}).status_code == 404


def test_company_uploaded_applicant_gets_email_only(c):
    gt = token(c, "manager@lires.bh")
    with c.app.app_context():
        app = (Application.query.join(Candidate).join(JobPosting)
               .filter(Candidate.company_id.isnot(None), JobPosting.code == "BIA-2026-002",
                       Application.status == "evaluated").first())
        app.candidate.email = "walkin@example.bh"
        db.session.commit()
        aid = app.application_id
        before = Notification.query.count()
    iv = schedule(c, aid).json["interview"]
    with c.app.app_context():
        mail = EmailOutbox.query.filter_by(to_email="walkin@example.bh").one()
        assert mail.ics and "reply to the hiring team" in mail.body_text
        assert Notification.query.filter(Notification.type == "interview.scheduled").count() == 0
        assert Notification.query.count() == before
    r = c.post(f"/api/interviews/{iv['interview_id']}/confirm", headers=gt)
    assert r.status_code == 200 and r.json["interview"]["status"] == "confirmed"


def test_staff_cannot_confirm_for_registered_candidate(c):
    _, aid = candidate2_application(c)
    ivid = schedule(c, aid).json["interview"]["interview_id"]
    r = c.post(f"/api/interviews/{ivid}/confirm", headers=token(c, "manager@lires.bh"))
    assert r.status_code == 409


def test_interviews_list_scoped_and_timezone(c):
    gt = token(c, "manager@lires.bh")
    items = c.get("/api/interviews?when=all", headers=gt).json["items"]
    assert items and all(i["scheduled_at"].endswith("Z") for i in items)
    assert c.get("/api/interviews", headers=token(c, "manager@finserve.bh")).json["items"] == []
    assert c.get("/api/interviews", headers=token(c, "candidate@lires.bh")).status_code == 403


def test_interviews_work_without_timezone_database(c, monkeypatch):
    """Windows Python has no IANA tz database unless the `tzdata` package is installed: ZoneInfo('Asia/Bahrain')
    raised inside the email template and turned scheduling and confirming into 500s. Notifications must never
    break the request, and email times must still be written in Bahrain time."""
    import zoneinfo

    def missing(key):
        raise zoneinfo.ZoneInfoNotFoundError(f"No time zone found with key {key}")
    monkeypatch.setattr(zoneinfo, "ZoneInfo", missing)
    h, aid = candidate2_application(c)
    r = schedule(c, aid)
    assert r.status_code == 201, r.json
    ivid = r.json["interview"]["interview_id"]
    assert c.post(f"/api/me/interviews/{ivid}/confirm", headers=h).status_code == 200
    with c.app.app_context():
        mail = EmailOutbox.query.filter(EmailOutbox.to_email == "candidate2@lires.bh",
                                        EmailOutbox.subject.contains("Interview invitation")).one()
        assert "10:00" in mail.body_text  # 07:00 UTC shown as 10:00 Bahrain time even without tz data
