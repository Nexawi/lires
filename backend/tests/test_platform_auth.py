"""v2 platform: data model, migration, accounts, login, registration, verification and password reset."""
import sqlite3
from pathlib import Path

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.models import Company, JobPosting, User

from tests.conftest import PASSWORD, token

FIXTURES = Path(__file__).parent / "fixtures"


# ---------------------------------------------------------------- Task 1: model + seed + migration
def test_seed_has_companies_and_roles(client):
    with client.app.app_context():
        assert Company.query.count() == 3
        cand = User.query.filter_by(email="candidate@lires.bh").one()
        assert cand.role == "candidate" and cand.company_id is None and cand.email_verified
        assert all(j.company_id is not None for j in JobPosting.query.all())
        fs = User.query.filter_by(email="manager@finserve.bh").one()
        assert fs.company.name == "Bahrain FinServe"
        pending = Company.query.filter_by(status="pending").one()
        assert pending.name == "Pending Startup W.L.L."


def test_migration_backfills_v1_database(tmp_path):
    dbfile = tmp_path / "v1.db"
    con = sqlite3.connect(dbfile)
    con.executescript((FIXTURES / "v1_schema.sql").read_text())
    con.executescript("""
        INSERT INTO users (user_id,name,email,password_hash,role,is_active,created_at)
            VALUES (1,'Old Manager','old@corp.bh','x','manager',1,'2026-01-01');
        INSERT INTO users (user_id,name,email,password_hash,role,is_active,created_at)
            VALUES (2,'Old Admin','oldadmin@corp.bh','x','admin',1,'2026-01-01');
        INSERT INTO job_postings (job_id,code,title,criteria_json,created_at)
            VALUES (1,'OLD-1','Old Job','[]','2026-01-01');
        INSERT INTO candidates (candidate_id,name,created_at) VALUES (1,'Old Cand','2026-01-01');
        INSERT INTO applications (application_id,candidate_id,job_id,status,submitted_at,tracking_code)
            VALUES (1,1,1,'evaluated','2026-01-01','LRS-OLD');
    """)
    con.commit()
    con.close()

    Cfg = type("Cfg", (TestConfig,), {"SQLALCHEMY_DATABASE_URI": f"sqlite:///{dbfile}", "UPLOAD_DIR": tmp_path})
    app = create_app(Cfg)
    with app.app_context():
        demo = Company.query.filter_by(name="LIRES Demo Company").one()
        assert demo.status == "approved"
        assert db.session.get(JobPosting, 1).company_id == demo.company_id
        mgr = db.session.get(User, 1)
        assert mgr.company_id == demo.company_id and mgr.email_verified is True
        assert db.session.get(User, 2).company_id is None  # admin stays platform-level
        from app.models import Candidate
        assert db.session.get(Candidate, 1).company_id == demo.company_id
        cols = {c["name"] for c in db.inspect(db.engine).get_columns("applications")}
        assert "cv_version" in cols
        # idempotent: a second start does not create another demo company
        from app.migrations import migrate
        migrate(app)
        assert Company.query.filter_by(name="LIRES Demo Company").count() == 1
        db.session.remove()


# ---------------------------------------------------------------- Task 3: accounts
import re  # noqa: E402

import pytest  # noqa: E402

from app.models import Candidate, EmailOutbox, Notification  # noqa: E402
from tests.conftest import build_app, cv_file, teardown  # noqa: E402


@pytest.fixture()
def fresh(tmp_path):
    c = build_app(tmp_path)
    yield c
    teardown(c)


def _register(c, email="sara@example.bh", name="Sara Test", consent="true", file=None, password="Password1"):
    return c.post("/api/auth/register/candidate", content_type="multipart/form-data", data={
        "name": name, "email": email, "password": password, "phone": "+973 3999 0000", "consent": consent,
        "file": file or cv_file(name, ["Python", "SQL"])})


def _last_link(c, email, path):
    with c.app.app_context():
        row = EmailOutbox.query.filter_by(to_email=email).order_by(EmailOutbox.email_id.desc()).first()
        m = re.search(path + r"\?token=([\w\-\.]+)", row.body_text)
        return m.group(1)


def test_register_candidate_creates_account_without_ai(fresh, monkeypatch):
    from app.services.llm_engine import LLMEngine

    def boom(*a, **k):
        raise AssertionError("LLM must not run at registration")
    monkeypatch.setattr(LLMEngine, "parse_resume", boom)
    monkeypatch.setattr(LLMEngine, "evaluate", boom)
    r = _register(fresh)
    assert r.status_code == 201, r.json
    assert r.json["user"]["role"] == "candidate" and r.json["home"] == "/me" and r.json["access_token"]
    with fresh.app.app_context():
        u = User.query.filter_by(email="sara@example.bh").one()
        cand = Candidate.query.filter_by(user_id=u.user_id).one()
        assert cand.cv_version == 1 and "Sara Test" in cand.resume_text
        assert not cand.parsed_data_json and cand.parse_cv_version is None and cand.consent
        assert EmailOutbox.query.filter(EmailOutbox.to_email == "sara@example.bh",
                                        EmailOutbox.subject.contains("Verify your email")).count() == 1


def test_register_candidate_validation(fresh):
    assert "Consent" in _register(fresh, consent="false").json["error"]
    import io
    r = _register(fresh, file=(io.BytesIO(b"plain text"), "cv.txt"))
    assert r.status_code == 400 and "Unsupported format" in r.json["error"]
    assert _register(fresh, password="short").status_code == 400
    assert _register(fresh, email="not-an-email").status_code == 400


def test_register_duplicate_email_case_insensitive(fresh):
    with fresh.app.app_context():
        n_users = User.query.count()
    files_before = set(p.name for p in fresh.tmp.iterdir())
    r = _register(fresh, email="MANAGER@LIRES.BH")
    assert r.status_code == 409
    r = fresh.post("/api/auth/register/company", json={"company_name": "Other Co", "name": "X Y",
                                                       "email": "Candidate@Lires.bh", "password": "Password1"})
    assert r.status_code == 409
    with fresh.app.app_context():
        assert User.query.count() == n_users and Company.query.filter_by(name="Other Co").count() == 0
    assert set(p.name for p in fresh.tmp.iterdir()) == files_before  # no stray CV file


def test_register_company_pending_cannot_open_jobs(fresh):
    r = fresh.post("/api/auth/register/company", json={
        "company_name": "Acme Bahrain", "industry": "Retail", "name": "Ali Acme", "email": "ali@acme.bh",
        "password": "Password1", "title": "HR Lead"})
    assert r.status_code == 201 and r.json["home"] == "/analytics"
    assert r.json["user"]["role"] == "manager" and r.json["user"]["company"]["status"] == "pending"
    h = {"Authorization": f"Bearer {r.json['access_token']}"}
    tok = _last_link(fresh, "ali@acme.bh", "/verify-email")
    assert fresh.post("/api/auth/verify-email", json={"token": tok}).status_code == 200
    job = {"title": "Cashier", "department": "Stores"}
    r = fresh.post("/api/jobs", headers=h, json={**job, "status": "open"})
    assert r.status_code == 403 and "awaiting approval" in r.json["error"]
    assert fresh.post("/api/jobs", headers=h, json={**job, "status": "draft"}).status_code == 201
    assert all(j["title"] != "Cashier" for j in fresh.get("/api/public/jobs").json["jobs"])
    assert fresh.post("/api/auth/register/company", json={
        "company_name": "acme bahrain", "name": "Bee Acme", "email": "b@acme.bh", "password": "Password1"}).status_code == 409
    with fresh.app.app_context():
        assert Notification.query.filter_by(type="company.pending").count() >= 1


def test_unverified_company_cannot_open_jobs(fresh):
    r = fresh.post("/api/auth/register/company", json={
        "company_name": "Beta Co", "name": "Bo Beta", "email": "bo@beta.bh", "password": "Password1"})
    h = {"Authorization": f"Bearer {r.json['access_token']}"}
    with fresh.app.app_context():
        c = Company.query.filter_by(name="Beta Co").one()
        c.status = "approved"
        db.session.commit()
    r = fresh.post("/api/jobs", headers=h, json={"title": "Dev", "status": "open"})
    assert r.status_code == 403 and "Verify your email" in r.json["error"]


def test_verify_email_token(fresh, monkeypatch):
    _register(fresh, email="v@example.bh")
    assert fresh.post("/api/auth/verify-email", json={"token": "garbage"}).status_code == 400
    tok = _last_link(fresh, "v@example.bh", "/verify-email")
    fresh.app.config["VERIFY_TTL_H"] = -1  # every token is now expired
    assert fresh.post("/api/auth/verify-email", json={"token": tok}).status_code == 400
    fresh.app.config["VERIFY_TTL_H"] = 72
    assert fresh.post("/api/auth/verify-email", json={"token": tok}).status_code == 200
    with fresh.app.app_context():
        assert User.query.filter_by(email="v@example.bh").one().email_verified


def test_resend_verification(fresh):
    r = _register(fresh, email="re@example.bh")
    h = {"Authorization": f"Bearer {r.json['access_token']}"}
    assert fresh.post("/api/auth/resend-verification", headers=h).status_code == 200
    with fresh.app.app_context():
        assert EmailOutbox.query.filter_by(to_email="re@example.bh").count() == 2


def test_password_reset_flow(fresh):
    with fresh.app.app_context():
        before = EmailOutbox.query.count()
    assert fresh.post("/api/auth/forgot-password", json={"email": "nobody@x.bh"}).status_code == 200
    with fresh.app.app_context():
        assert EmailOutbox.query.count() == before
    assert fresh.post("/api/auth/forgot-password", json={"email": "Candidate2@lires.bh"}).status_code == 200
    tok = _last_link(fresh, "candidate2@lires.bh", "/reset-password")
    assert fresh.post("/api/auth/reset-password", json={"token": tok, "password": "short"}).status_code == 400
    assert fresh.post("/api/auth/reset-password", json={"token": tok, "password": "NewPass123"}).status_code == 200
    assert fresh.post("/api/auth/login", json={"email": "candidate2@lires.bh", "password": "NewPass123"}).status_code == 200
    assert fresh.post("/api/auth/reset-password", json={"token": tok, "password": "Another123"}).status_code == 400


def test_login_returns_home_per_role(client):
    def login(e):
        return client.post("/api/auth/login", json={"email": e, "password": PASSWORD}).json
    assert login("candidate@lires.bh")["home"] == "/me"
    rec = login("recruiter@lires.bh")
    assert rec["home"] == "/analytics" and rec["user"]["company"]["name"] == "Gulf Tech Solutions"
    assert login("admin@lires.bh")["home"] == "/admin/companies"
    # the v1 role selector is ignored: the role always comes from the account
    r = client.post("/api/auth/login", json={"email": "recruiter@lires.bh", "password": PASSWORD, "role": "admin"})
    assert r.status_code == 200 and r.json["user"]["role"] == "recruiter"


def test_register_rate_limited(fresh):
    codes = [fresh.post("/api/auth/register/company", json={
        "company_name": f"RL {i}", "name": "R L", "email": f"rl{i}@x.bh", "password": "Password1"}).status_code
        for i in range(6)]
    assert codes[:5] == [201] * 5 and codes[5] == 429


def test_candidate_cannot_use_staff_api(client):
    h = token(client, "candidate@lires.bh")
    for path in ("/api/jobs", "/api/applications", "/api/candidates", "/api/analytics", "/api/users"):
        assert client.get(path, headers=h).status_code == 403, path


def test_database_url_pins_installed_psycopg2_driver(monkeypatch):
    """SQLAlchemy 2.1 maps a bare postgresql:// URL to psycopg 3, which is not installed (requirements ship psycopg2)."""
    from app.config import _database_url
    for raw in ("postgres://u:p@h:6543/postgres", "postgresql://u:p@h:6543/postgres"):
        monkeypatch.setenv("DATABASE_URL", raw)
        assert _database_url() == "postgresql+psycopg2://u:p@h:6543/postgres"
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg2://u:p@h/db")
    assert _database_url() == "postgresql+psycopg2://u:p@h/db"
