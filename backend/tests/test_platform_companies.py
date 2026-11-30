"""v2: company profile, platform admin company management and email outbox, analytics for both sides."""
import pytest

from app.models import Company, Notification, User

from tests.conftest import build_app, teardown, token
from tests.test_platform_candidate import HIDDEN, keys_in


@pytest.fixture()
def c(tmp_path):
    cl = build_app(tmp_path)
    yield cl
    teardown(cl)


def test_admin_approves_company_and_notifies(c):
    adm = token(c, "admin@lires.bh")
    items = c.get("/api/admin/companies?status=pending", headers=adm).json["items"]
    assert [i["name"] for i in items] == ["Pending Startup W.L.L."]
    assert items[0]["staff_count"] == 1 and items[0]["job_count"] == 1
    cid = items[0]["company_id"]
    r = c.post(f"/api/admin/companies/{cid}/approve", headers=adm)
    assert r.status_code == 200 and r.json["company"]["status"] == "approved"
    with c.app.app_context():
        owner = User.query.filter_by(email="owner@pendingstartup.bh").one()
        assert Notification.query.filter_by(user_id=owner.user_id, type="company.approved").count() == 1
    h = token(c, "owner@pendingstartup.bh")
    jid = c.get("/api/jobs", headers=h).json["jobs"][0]["job_id"]
    assert c.put(f"/api/jobs/{jid}", headers=h, json={"status": "open"}).status_code == 200
    assert any(j["title"] == "Operations Associate" for j in c.get("/api/public/jobs").json["jobs"])
    assert c.post(f"/api/admin/companies/{cid}/suspend", headers=adm).json["company"]["status"] == "suspended"
    assert c.post("/api/auth/login", json={"email": "owner@pendingstartup.bh", "password": "Lires@2026"}).status_code == 403
    assert c.get("/api/admin/companies", headers=token(c, "manager@lires.bh")).status_code == 403


def test_admin_outbox(c):
    c.post("/api/auth/forgot-password", json={"email": "candidate2@lires.bh"})
    adm = token(c, "admin@lires.bh")
    items = c.get("/api/admin/outbox", headers=adm).json["items"]
    assert items[0]["to_email"] == "candidate2@lires.bh" and items[0]["status"] == "logged"
    assert "reset-password?token=" in items[0]["body_text"]
    assert c.get("/api/admin/outbox", headers=token(c, "manager@lires.bh")).status_code == 403


def test_manager_edits_own_company_only(c):
    mgr = token(c, "manager@lires.bh")
    assert c.get("/api/company", headers=mgr).json["company"]["name"] == "Gulf Tech Solutions"
    r = c.put("/api/company", headers=mgr, json={"industry": "AI Software", "website": "https://gt.example.bh",
                                                  "status": "approved"})
    assert r.status_code == 200 and r.json["company"]["industry"] == "AI Software"
    assert c.put("/api/company", headers=mgr, json={"website": "ftp://x"}).status_code == 400
    assert c.put("/api/company", headers=mgr, json={"name": "Bahrain FinServe"}).status_code == 409
    assert c.put("/api/company", headers=token(c, "recruiter@lires.bh"), json={"industry": "X"}).status_code == 403
    assert c.get("/api/company", headers=token(c, "recruiter@lires.bh")).status_code == 200


def test_company_dashboard_has_weekly_and_interviews(c):
    d = c.get("/api/analytics", headers=token(c, "manager@lires.bh")).json
    assert len(d["applicants_per_week"]) == 8 and sum(w["count"] for w in d["applicants_per_week"]) > 0
    assert d["upcoming_interviews"] and d["upcoming_interviews"][0]["candidate_name"] == "Yousef Al-Mansoori"
    assert d["kpis"]["platform_applicants"] >= 2


def test_candidate_analytics_shape_and_privacy(c):
    h = token(c, "candidate@lires.bh")
    d = c.get("/api/me/analytics", headers=h).json
    for k in ("completeness", "by_stage", "scores", "avg_score", "top_gaps", "skills_vs_market", "upcoming_interviews"):
        assert k in d, k
    assert len(d["scores"]) == 3 and all(s["company_name"] for s in d["scores"])
    assert d["upcoming_interviews"] and d["by_stage"]
    assert not HIDDEN & set(keys_in(d))
    assert c.get("/api/me/analytics", headers=token(c, "manager@lires.bh")).status_code == 403
