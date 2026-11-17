"""Regression tests for issues found in the code review (written before the fixes)."""
import threading

import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.models import Application, Candidate
from app.seed import SAMPLES, C, resume_text, seed_all, write_pdf


@pytest.fixture()
def client(tmp_path):
    class Cfg(TestConfig):
        UPLOAD_DIR = tmp_path
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'review.db'}"  # file DB = realistic concurrency

    app = create_app(Cfg)
    with app.app_context():
        seed_all(app)
    c = app.test_client()
    c.app, c.tmp = app, tmp_path
    yield c
    with app.app_context():
        db.drop_all()


def login(client, email="recruiter@lires.bh"):
    r = client.post("/api/auth/login", json={"email": email, "password": "Lires@2026"})
    return {"Authorization": f"Bearer {r.json['access_token']}"}


def test_dedupe_keeps_application_when_same_person_applies_to_second_job(client):
    """Bug: _dedupe deleted the temp candidate and the delete-orphan cascade also deleted the new application."""
    h = login(client)
    tariq = next(s for s in C if s[0] == "Tariq Mansoor")
    pdf = client.tmp / "tariq_again.pdf"
    write_pdf(resume_text(tariq), pdf)
    bia = next(j for j in client.get("/api/jobs", headers=h).json["jobs"] if j["code"] == "BIA-2026-002")
    r = client.post("/api/applications/upload", headers=h, content_type="multipart/form-data",
                    data={"job_id": str(bia["job_id"]), "files": [(open(pdf, "rb"), "tariq.pdf")]})
    aid = r.json["created"][0]["application_id"]
    got = client.get(f"/api/applications/{aid}", headers=h)
    assert got.status_code == 200, got.json
    app = got.json["application"]
    assert app["status"] == "evaluated"
    with client.app.app_context():
        people = Candidate.query.filter(Candidate.name == "Tariq Mansoor").all()
        assert len(people) == 1, "same email must resolve to one candidate record"
        assert {a.job.code for a in people[0].applications} == {"CSC-2026-ENG", "BIA-2026-002"}


def test_duplicate_application_to_same_job_is_rejected_cleanly(client):
    h = login(client)
    tariq = next(s for s in C if s[0] == "Tariq Mansoor")
    pdf = client.tmp / "tariq_dup.pdf"
    write_pdf(resume_text(tariq), pdf)
    r = client.post("/api/applications/upload", headers=h, content_type="multipart/form-data",
                    data={"job_id": "1", "files": [(open(pdf, "rb"), "tariq.pdf")]})
    aid = r.json["created"][0]["application_id"]
    p = client.get(f"/api/applications/poll?ids={aid}", headers=h).json["items"][0]
    assert p["status"] == "failed" and "Duplicate" in p["error"]


def test_portal_applicant_name_is_not_overwritten_by_parser(client):
    """Bug: the name typed by the applicant was replaced with whatever the parser guessed."""
    pdf = client.tmp / "x.pdf"
    write_pdf("CURRICULUM VITAE\nProfile\n" + resume_text(SAMPLES[2]).split("\n", 1)[1], pdf)
    form = {"job_id": "3", "name": "Salman Bin Ahmed Al-Khalifa", "email": "sk@example.bh", "consent": "true",
            "file": (open(pdf, "rb"), "cv.pdf")}
    code = client.post("/api/public/apply", data=form, content_type="multipart/form-data").json["tracking_code"]
    s = client.get(f"/api/public/status?code={code}&email=sk@example.bh").json
    assert s["candidate_name"] == "Salman Bin Ahmed Al-Khalifa"


def test_public_apply_is_rate_limited(client):
    """Unauthenticated upload endpoint must not accept unlimited submissions from one client."""
    codes = []
    for i in range(12):
        r = client.post("/api/public/apply", data={"job_id": "3", "name": "Spam Bot", "email": f"s{i}@x.io",
                                                   "consent": "true"}, content_type="multipart/form-data")
        codes.append(r.status_code)
    assert 429 in codes


def test_stuck_processing_applications_are_requeued_on_startup(client, tmp_path):
    """A server restart mid-evaluation left applications in 'processing' forever."""
    with client.app.app_context():
        a = Application.query.first()
        a.status, a.stage_note, a.finalized = "processing", "LLM semantic parsing", False
        db.session.commit()
        aid = a.application_id
    from app.services.pipeline import recover_stuck
    with client.app.app_context():
        n = recover_stuck()
        assert n >= 1
        assert db.session.get(Application, aid).status == "evaluated"


def test_llm_usage_is_returned_per_call_not_shared(client):
    """Token usage was read from a shared attribute → wrong numbers under concurrent workers."""
    from app.services.llm_engine import OllamaClient
    import inspect
    sig = inspect.signature(OllamaClient.chat_json)
    src = inspect.getsource(OllamaClient.chat_json)
    assert "last_usage" not in src, "usage must be returned with the result, not stored on the shared client"
    assert sig.return_annotation is not dict


def test_sqlite_concurrent_writes_do_not_lock(client):
    """Two background workers writing at once must not raise 'database is locked'."""
    errors = []
    app = client.app

    def worker(i):
        with app.app_context():
            try:
                for _ in range(15):
                    a = Application.query.get(i)
                    a.notes = f"n{_}"
                    db.session.commit()
            except Exception as e:  # noqa: BLE001
                errors.append(repr(e))
            finally:
                db.session.remove()

    ts = [threading.Thread(target=worker, args=(i,)) for i in (1, 2, 3)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert not errors, errors


def test_settings_hide_database_host_from_recruiters(client):
    s = client.get("/api/settings", headers=login(client)).json
    assert s["database"]["host"] in (None, "hidden", "local file")
