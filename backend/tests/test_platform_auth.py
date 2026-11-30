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
