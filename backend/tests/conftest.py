"""Shared test helpers: app factory, login tokens and CV files."""
import io

import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.seed import seed_all, write_pdf

PASSWORD = "Lires@2026"


def build_app(tmp, file_db: bool = False, **overrides):
    """TEST_PG_SERVER=postgresql+psycopg2://user@host:port/postgres runs the suite against Postgres: every test app
    gets its own throwaway database (created here, dropped in teardown), mirroring SQLite's per-app isolation."""
    attrs = {"UPLOAD_DIR": tmp, **overrides}
    pg = pg_database()
    if pg:
        attrs["SQLALCHEMY_DATABASE_URI"] = pg
    elif file_db:
        attrs["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{tmp / 'test.db'}"
    Cfg = type("Cfg", (TestConfig,), attrs)
    app = create_app(Cfg)
    with app.app_context():
        seed_all(app)
    c = app.test_client()
    c.app, c.tmp = app, tmp
    return c


def teardown(c):
    with c.app.app_context():
        url = str(db.engine.url.render_as_string(hide_password=False))
        db.session.remove()
        db.drop_all()
        db.engine.dispose()
    drop_pg_database(url)


def _pg_admin():
    import os

    import sqlalchemy as sa
    server = os.getenv("TEST_PG_SERVER")
    return sa.create_engine(server, isolation_level="AUTOCOMMIT") if server else None


def pg_database() -> str | None:
    import uuid

    import sqlalchemy as sa
    admin = _pg_admin()
    if admin is None:
        return None
    name = f"lires_t_{uuid.uuid4().hex[:10]}"
    with admin.connect() as c:
        c.execute(sa.text(f'CREATE DATABASE "{name}"'))
    admin.dispose()
    return admin.url.set(database=name).render_as_string(hide_password=False)


def drop_pg_database(url: str):
    import sqlalchemy as sa
    admin = _pg_admin()
    if admin is None or "/lires_t_" not in url:
        return
    with admin.connect() as c:
        c.execute(sa.text(f'DROP DATABASE IF EXISTS "{url.rsplit("/", 1)[1]}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    c = build_app(tmp_path_factory.mktemp("uploads"))
    yield c
    teardown(c)


def token(client, email, pw=PASSWORD):
    r = client.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.json
    return {"Authorization": f"Bearer {r.json['access_token']}"}


def make_cv(name: str, skills: list[str], years: int = 5, title: str = "Software Engineer") -> bytes:
    """A real, text-based PDF CV (bytes) for upload tests."""
    import tempfile
    from pathlib import Path
    text = "\n".join([name, title, f"Manama, Bahrain | {name.split()[0].lower()}@example.bh", "",
                      "PROFESSIONAL SUMMARY", f"{title} with {years} years of professional experience.", "",
                      "SKILLS", ", ".join(skills), "", "EDUCATION", "B.Sc. Computer Science, University of Bahrain"])
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "cv.pdf"
        write_pdf(text, p)
        return p.read_bytes()


def cv_file(name="Test Person", skills=("Python",), filename="cv.pdf"):
    return (io.BytesIO(make_cv(name, list(skills))), filename)
