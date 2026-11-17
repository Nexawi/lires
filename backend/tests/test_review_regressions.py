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


# ---------------- findings from the code-review subagent ----------------
def _upload(client, h, job_id, path, name):
    return client.post("/api/applications/upload", headers=h, content_type="multipart/form-data",
                       data={"job_id": str(job_id), "files": [(open(path, "rb"), name)]})


def test_c1_reevaluation_preserves_human_hiring_stage(client):
    mgr = login(client, "manager@lires.bh")
    items = client.get("/api/applications?job_id=1", headers=mgr).json["items"]
    a, b = [x for x in items if not x["finalized"]][:2]
    client.patch(f"/api/applications/{a['application_id']}", json={"status": "interview"}, headers=mgr)
    client.patch(f"/api/applications/{b['application_id']}", json={"status": "rejected"}, headers=mgr)
    client.post("/api/jobs/1/rescore", headers=mgr)
    client.post(f"/api/applications/{b['application_id']}/reevaluate", headers=mgr)
    got = {x["application_id"]: x["status"] for x in client.get("/api/applications?job_id=1", headers=mgr).json["items"]}
    assert got[a["application_id"]] == "interview"
    assert got[b["application_id"]] == "rejected"


def test_c2_dedupe_preserves_existing_skills(client):
    h = login(client)
    tariq = next(s for s in C if s[0] == "Tariq Mansoor")
    with client.app.app_context():
        before = len(Candidate.query.filter_by(name="Tariq Mansoor").first().skills)
    pdf = client.tmp / "t2.pdf"
    write_pdf(resume_text(tariq), pdf)
    _upload(client, h, 2, pdf, "t2.pdf")
    with client.app.app_context():
        c = Candidate.query.filter_by(name="Tariq Mansoor").one()
        assert len(c.skills) >= before > 0


def test_c2_portal_cannot_overwrite_existing_profile(client):
    with client.app.app_context():
        victim = Candidate.query.filter_by(name="Zainab Al-Mahmood").one()
        email, title, cid = victim.email, victim.current_title, victim.candidate_id
        victim.verified = True
        db.session.commit()
    pdf = client.tmp / "evil.pdf"
    write_pdf("Mallory Hacker\nChief Hacker\n10 years Python React Docker AWS\nExpected salary: 9,000 BHD", pdf)
    r = client.post("/api/public/apply", content_type="multipart/form-data", data={
        "job_id": "2", "name": "Mallory Hacker", "email": email.upper(), "consent": "true",
        "file": (open(pdf, "rb"), "evil.pdf")})
    assert r.status_code == 201
    with client.app.app_context():
        v = db.session.get(Candidate, cid)
        assert v.current_title == title and v.name == "Zainab Al-Mahmood" and v.expected_salary != 9000


def test_i1_pdf_export_survives_markup_in_resume(client):
    h = login(client)
    pdf = client.tmp / "markup.pdf"
    write_pdf("Ali <b>Bold & Co\nSenior Python Developer\nLocation: <b>Manama <img src=\"/etc/passwd\"/>\n"
              "6 years Python Flask React PostgreSQL Docker", pdf)
    aid = _upload(client, h, 1, pdf, "markup.pdf").json["created"][0]["application_id"]
    rid = client.get(f"/api/applications/{aid}", headers=h).json["application"]["report_id"]
    r = client.get(f"/api/reports/{rid}/pdf", headers=h)
    assert r.status_code == 200 and r.data[:4] == b"%PDF"
    r.headers["Content-Disposition"].encode("latin-1")


def test_i1_pdf_download_with_arabic_name(client):
    h = login(client, "manager@lires.bh")
    a = client.get("/api/applications?job_id=1", headers=h).json["items"][1]
    client.put(f"/api/candidates/{a['candidate_id']}", headers=h, json={"name": "إبراهيم أحمد"})
    client.post(f"/api/applications/{a['application_id']}/report", headers=h)
    rid = client.get(f"/api/applications/{a['application_id']}", headers=h).json["application"]["report_id"]
    r = client.get(f"/api/reports/{rid}/pdf", headers=h)
    assert r.status_code == 200
    r.headers["Content-Disposition"].encode("latin-1")


def test_i2_arabic_filename_is_accepted(client):
    h = login(client)
    pdf = client.tmp / "ar.pdf"
    write_pdf(resume_text(SAMPLES[0]), pdf)
    r = _upload(client, h, 1, pdf, "السيرة الذاتية.pdf")
    assert len(r.json["created"]) == 1, r.json


def test_i7_portal_rejects_absurd_salary(client):
    pdf = client.tmp / "s.pdf"
    write_pdf(resume_text(SAMPLES[1]), pdf)
    r = client.post("/api/public/apply", content_type="multipart/form-data", data={
        "job_id": "1", "name": "Nadia K", "email": "nk@example.bh", "consent": "true", "expected_salary": "-500",
        "file": (open(pdf, "rb"), "s.pdf")})
    assert r.status_code == 400


def test_i8_manager_cannot_force_delete_job_with_finalized_evaluations(client):
    mgr = login(client, "manager@lires.bh")
    r = client.delete("/api/jobs/1?force=1", headers=mgr)
    assert r.status_code == 403


def test_csv_formula_injection_is_neutralised(client):
    from app.services.reports import _csv
    import csv
    import io
    row = next(csv.reader(io.StringIO(_csv([["=HYPERLINK(\"http://x\")", "+1", "ok", -3.5]]).decode("utf-8-sig"))))
    assert row == ["'=HYPERLINK(\"http://x\")", "'+1", "ok", "-3.5"]  # numbers are untouched


def test_unknown_api_route_returns_json_404(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and r.is_json


def test_bad_query_params_are_400_not_500(client):
    h = login(client)
    assert client.get("/api/applications?job_id=abc", headers=h).status_code == 400
