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
