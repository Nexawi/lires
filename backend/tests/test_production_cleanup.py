"""Production-readiness: company staff see no server internals; staff control their own email notifications."""
import pytest

from tests.conftest import build_app, teardown, token


@pytest.fixture()
def c(tmp_path):
    cl = build_app(tmp_path)
    yield cl
    teardown(cl)


@pytest.mark.parametrize("email", ["manager@lires.bh", "recruiter@lires.bh"])
def test_system_settings_are_admin_only(c, email):
    assert c.get("/api/settings", headers=token(c, email)).status_code == 403


@pytest.mark.parametrize("email", ["manager@lires.bh", "recruiter@lires.bh"])
def test_engine_status_is_admin_only(c, email):
    assert c.get("/api/engine-status", headers=token(c, email)).status_code == 403


def test_admin_still_sees_system_settings_and_engine_status(c):
    adm = token(c, "admin@lires.bh")
    assert c.get("/api/settings", headers=adm).status_code == 200
    assert c.get("/api/engine-status", headers=adm).status_code == 200


def test_staff_can_turn_email_notifications_off_and_on(c):
    rec = token(c, "recruiter@lires.bh")
    r = c.put("/api/auth/me", headers=rec, json={"notify_email": False})
    assert r.status_code == 200 and r.json["user"]["notify_email"] is False
    assert c.get("/api/auth/me", headers=rec).json["user"]["notify_email"] is False
    assert c.put("/api/auth/me", headers=rec, json={"notify_email": True}).json["user"]["notify_email"] is True


def test_account_update_ignores_fields_other_than_notification_preference(c):
    rec = token(c, "recruiter@lires.bh")
    r = c.put("/api/auth/me", headers=rec, json={"role": "admin", "company_id": 999, "email": "x@y.z"})
    assert r.status_code == 200
    u = r.json["user"]
    assert u["role"] == "recruiter" and u["email"] == "recruiter@lires.bh" and u["company_id"] != 999


def test_demo_accounts_listed_on_seeded_database(c):
    r = c.get("/api/public/demo-accounts")
    assert r.status_code == 200
    emails = [a["email"] for a in r.json["accounts"]]
    assert {"candidate@lires.bh", "manager@lires.bh", "recruiter@lires.bh", "admin@lires.bh"} <= set(emails)
    assert r.json["password"] == "Lires@2026"


def test_demo_accounts_hidden_when_switched_off(tmp_path):
    cl = build_app(tmp_path, SHOW_DEMO_ACCOUNTS=False)
    try:
        assert cl.get("/api/public/demo-accounts").json == {"accounts": [], "password": None}
    finally:
        teardown(cl)


def test_demo_accounts_hidden_when_demo_users_do_not_exist(c):
    from app.extensions import db
    from app.models import User
    with c.app.app_context():
        User.query.filter(User.email.like("%@lires.bh") | User.email.like("%@finserve.bh")
                          | User.email.like("%@pendingstartup.bh")).update({"is_active": False}, synchronize_session=False)
        db.session.commit()
    assert c.get("/api/public/demo-accounts").json["accounts"] == []


# ---- small fixes before the presentation ----
def test_candidate_cannot_confirm_an_interview_whose_time_has_passed(c):
    from datetime import timedelta
    from app.extensions import db
    from app.models import Interview, JobPosting, utcnow
    h = token(c, "candidate2@lires.bh")
    with c.app.app_context():
        jid = JobPosting.query.filter_by(code="BIA-2026-002").one().job_id
    aid = c.post("/api/me/applications", headers=h, json={"job_id": jid}).json["application"]["application_id"]
    body = {"scheduled_at": "2027-03-20T10:00:00+03:00", "duration_min": 45, "mode": "onsite",
            "location": "Bahrain WTC", "interviewers": "Dr. Noura"}
    ivid = c.post(f"/api/applications/{aid}/interviews", headers=token(c, "manager@lires.bh"),
                  json=body).json["interview"]["interview_id"]
    with c.app.app_context():  # the interview time goes by without a reply
        db.session.get(Interview, ivid).scheduled_at = utcnow() - timedelta(hours=2)
        db.session.commit()
    r = c.post(f"/api/me/interviews/{ivid}/confirm", headers=h)
    assert r.status_code == 409 and "passed" in r.json["error"]
    r = c.post(f"/api/me/interviews/{ivid}/reschedule-request", headers=h, json={"message": "Next week?"})
    assert r.status_code == 409 and "passed" in r.json["error"]


def test_duplicate_candidate_signup_race_returns_409_not_500(c, monkeypatch):
    import io
    from app.api import auth
    from tests.conftest import make_cv
    monkeypatch.setattr(auth, "_email_taken", lambda email: False)  # both requests passed the check at once
    form = lambda: {"name": "Race Tester", "email": "candidate@lires.bh", "password": "Str0ng-pass!", "consent": "true",
                    "file": (io.BytesIO(make_cv("Race Tester", ["Python"])), "cv.pdf")}
    r = c.post("/api/auth/register/candidate", data=form(), content_type="multipart/form-data")
    assert r.status_code == 409 and "already exists" in r.json["error"]


def test_duplicate_company_signup_race_returns_409_not_500(c, monkeypatch):
    from app.api import auth
    monkeypatch.setattr(auth, "_email_taken", lambda email: False)
    r = c.post("/api/auth/register/company", json={"name": "Race Owner", "email": "manager@lires.bh",
                                                   "password": "Str0ng-pass!", "company_name": "Race Co"})
    assert r.status_code == 409 and "already exists" in r.json["error"]


def test_past_interview_is_shown_without_reply_buttons(c):
    from datetime import timedelta
    from app.extensions import db
    from app.models import Interview, JobPosting, utcnow
    h = token(c, "candidate2@lires.bh")
    with c.app.app_context():
        jid = JobPosting.query.filter_by(code="BIA-2026-002").one().job_id
    aid = c.post("/api/me/applications", headers=h, json={"job_id": jid}).json["application"]["application_id"]
    ivid = c.post(f"/api/applications/{aid}/interviews", headers=token(c, "manager@lires.bh"),
                  json={"scheduled_at": "2027-03-20T10:00:00+03:00", "duration_min": 45, "mode": "onsite",
                        "location": "Bahrain WTC"}).json["interview"]["interview_id"]
    with c.app.app_context():
        db.session.get(Interview, ivid).scheduled_at = utcnow() - timedelta(hours=2)
        db.session.commit()
    iv = c.get(f"/api/me/applications/{aid}", headers=h).json["application"]["active_interview"]
    assert iv["can_respond"] is False


def test_static_dir_override(tmp_path, monkeypatch):
    """The installed desktop app serves the interface from its own folder (LIRES_STATIC_DIR)."""
    from app import create_app
    from app.config import TestConfig
    from app.extensions import db
    (tmp_path / "index.html").write_text("<p>packaged</p>")
    monkeypatch.setenv("LIRES_STATIC_DIR", str(tmp_path))
    app = create_app(TestConfig)
    r = app.test_client().get("/login")
    assert r.status_code == 200 and b"packaged" in r.data
    with app.app_context():
        db.session.remove()
        db.drop_all()
