"""Postgres-only: a Supabase database created with the v1 schema.sql must accept v2 data after the app's
automatic upgrade (e.g. the v1 CHECK constraint on users.role would reject candidate accounts).

Runs only when PG_TEST_ADMIN_URL points at a Postgres server where we may create databases, e.g.
    PG_TEST_ADMIN_URL=postgresql://postgres@127.0.0.1:5433/postgres pytest tests/test_postgres_upgrade.py
"""
import os
import uuid
from pathlib import Path

import pytest

ADMIN_URL = os.getenv("PG_TEST_ADMIN_URL")
pytestmark = pytest.mark.skipif(not ADMIN_URL, reason="PG_TEST_ADMIN_URL not set")


@pytest.fixture()
def v1_database():
    import sqlalchemy as sa
    name = f"lires_v1_{uuid.uuid4().hex[:8]}"
    admin = sa.create_engine(ADMIN_URL.replace("postgresql://", "postgresql+psycopg2://"), isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(sa.text(f'CREATE DATABASE "{name}"'))
        for role in ("anon", "authenticated"):  # Supabase built-in roles referenced by the schema's RLS statements
            c.execute(sa.text(f"DO $$ BEGIN CREATE ROLE {role} NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;"))
    url = ADMIN_URL.rsplit("/", 1)[0].replace("postgresql://", "postgresql+psycopg2://") + "/" + name
    eng = sa.create_engine(url)
    with eng.begin() as c:
        c.exec_driver_sql((Path(__file__).parent / "fixtures" / "v1_supabase_schema.sql").read_text())
        c.exec_driver_sql("""INSERT INTO users (name,email,password_hash,role) VALUES ('Old M','old@corp.bh','x','manager');
                             INSERT INTO job_postings (code,title,criteria_json,status) VALUES ('OLD-1','Old Job','[]','open');""")
    eng.dispose()
    yield url
    with admin.connect() as c:
        c.execute(sa.text(f'DROP DATABASE "{name}" WITH (FORCE)'))
    admin.dispose()


def test_v1_supabase_database_accepts_candidate_accounts(v1_database, tmp_path):
    from app import create_app
    from app.config import TestConfig
    from app.extensions import db
    from tests.conftest import cv_file
    Cfg = type("Cfg", (TestConfig,), {"SQLALCHEMY_DATABASE_URI": v1_database, "UPLOAD_DIR": tmp_path,
                                      "SQLALCHEMY_ENGINE_OPTIONS": {"pool_pre_ping": True}})
    app = create_app(Cfg)
    c = app.test_client()
    r = c.post("/api/auth/register/candidate", content_type="multipart/form-data", data={
        "name": "Pg Person", "email": "pg@example.bh", "password": "Password1", "consent": "true",
        "file": cv_file("Pg Person")})
    assert r.status_code == 201, r.json
    with app.app_context():
        from app.models import Company, JobPosting
        assert JobPosting.query.filter_by(code="OLD-1").one().company_id == \
            Company.query.filter_by(name="LIRES Demo Company").one().company_id
        db.session.remove()
        db.engine.dispose()
