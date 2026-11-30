"""Shared test helpers: app factory, login tokens and CV files."""
import io

import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.seed import seed_all, write_pdf

PASSWORD = "Lires@2026"


def build_app(tmp, file_db: bool = False, **overrides):
    attrs = {"UPLOAD_DIR": tmp, **overrides}
    if file_db:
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
        db.session.remove()
        db.drop_all()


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
