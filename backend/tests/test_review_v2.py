"""Regression tests for the v2 final code review (written before the fixes)."""
import pytest

from app.extensions import db
from app.models import Application, Candidate, EmailOutbox, JobPosting, Notification
from app.services.llm_engine import LLMEngine

from tests.conftest import build_app, cv_file, teardown, token


@pytest.fixture()
def c(tmp_path):
    cl = build_app(tmp_path)
    yield cl
    teardown(cl)


def job_id(cl, code):
    with cl.app.app_context():
        return JobPosting.query.filter_by(code=code).one().job_id


def test_cv_replaced_during_parse_does_not_attach_old_profile_to_new_cv(c, monkeypatch):
    """Review I1: a CV replaced while the LLM parses the old one must not receive the old CV's profile."""
    from werkzeug.datastructures import FileStorage
    from app.services.cv import store_cv
    real_parse = LLMEngine.parse_resume

    def parse(self, text):
        res = real_parse(self, text)
        cand = Candidate.query.filter_by(email="candidate2@lires.bh").one()
        buf, name = cv_file("Fatima Ali", ["Kubernetes"])
        assert store_cv(cand, FileStorage(stream=buf, filename=name)) is None
        db.session.commit()
        return res
    monkeypatch.setattr(LLMEngine, "parse_resume", parse)
    h = token(c, "candidate2@lires.bh")
    r = c.post("/api/me/applications", headers=h, json={"job_id": job_id(c, "BIA-2026-002")})
    assert r.status_code == 201
    with c.app.app_context():
        cand = Candidate.query.filter(Candidate.email == "candidate2@lires.bh", Candidate.user_id.isnot(None)).one()
        a = db.session.get(Application, r.json["application"]["application_id"])
        assert cand.cv_version == 2 and cand.parse_cv_version is None
        assert not cand.parsed_data_json  # v1's parse was NOT stored onto the v2 CV
        assert [s for s in cand.skills if s.source != "manual"] == []
        assert a.cv_version == 1 and a.suitability_score is not None  # still scored, consistently with v1


def test_withdrawn_application_is_never_rescored(c, monkeypatch):
    """Review I2: re-scoring a withdrawn application would send the candidate's (new) CV to the AI."""
    h = token(c, "candidate2@lires.bh")
    aid = c.post("/api/me/applications", headers=h, json={"job_id": job_id(c, "FIN-2026-DA1")}).json["application"]["application_id"]
    assert c.post(f"/api/me/applications/{aid}/withdraw", headers=h).status_code == 200
    c.post("/api/me/cv", headers=h, content_type="multipart/form-data", data={"file": cv_file("Fatima Ali", ["Rust"])})
    seen = []
    real = LLMEngine.evaluate

    def evaluate(self, profile, text, job):
        seen.append(text)
        return real(self, profile, text, job)
    monkeypatch.setattr(LLMEngine, "evaluate", evaluate)
    fs = token(c, "manager@finserve.bh")
    assert c.post(f"/api/applications/{aid}/reevaluate", headers=fs).status_code == 409
    c.post(f"/api/jobs/{job_id(c, 'FIN-2026-DA1')}/rescore", headers=fs)
    with c.app.app_context():
        a = db.session.get(Application, aid)
        assert a.status == "withdrawn" and a.cv_version == 1
    assert seen, "the rescore did run for the job's other applicants"
    assert not any("Rust" in t for t in seen)  # the withdrawn candidate's new CV never reached the AI


def test_erasure_removes_candidate_from_other_users_notifications_and_outbox(c):
    """Review I3: after DELETE /me no notification or email anywhere may still name the candidate."""
    h = token(c, "candidate2@lires.bh")
    aid = c.post("/api/me/applications", headers=h, json={"job_id": job_id(c, "BIA-2026-002")}).json["application"]["application_id"]
    c.post(f"/api/me/applications/{aid}/withdraw", headers=h)
    with c.app.app_context():
        assert Notification.query.filter(Notification.title.contains("Fatima Ali")).count() > 0
    assert c.delete("/api/me", headers=h, json={"password": "Lires@2026"}).status_code == 200
    with c.app.app_context():
        assert Notification.query.filter(db.or_(Notification.title.contains("Fatima Ali"),
                                                Notification.body.contains("Fatima Ali"))).count() == 0
        assert EmailOutbox.query.filter(db.or_(EmailOutbox.subject.contains("Fatima Ali"),
                                               EmailOutbox.body_text.contains("Fatima Ali"))).count() == 0


def test_email_delivery_does_not_share_the_ai_pipeline_workers(c):
    """Review I4: slow SMTP must not delay evaluations — mail gets its own executor."""
    submitted = {"pipeline": 0, "mail": 0}

    class Spy:
        def __init__(self, key):
            self.key = key

        def submit(self, *a, **k):
            submitted[self.key] += 1
    c.app.config.update(ASYNC_PROCESSING=True, SMTP_HOST="smtp.example.bh")
    ext = c.app.extensions["lires"]
    old = ext["executor"], ext.get("mail_executor")
    ext["executor"], ext["mail_executor"] = Spy("pipeline"), Spy("mail")
    try:
        with c.app.app_context():
            from app.services.mailer import queue_email
            queue_email("x@example.bh", "Hi", "Body")
    finally:
        ext["executor"], ext["mail_executor"] = old
        c.app.config.update(ASYNC_PROCESSING=False, SMTP_HOST="")
    assert submitted == {"pipeline": 0, "mail": 1}


def test_simultaneous_applications_parse_the_cv_only_once(tmp_path, monkeypatch):
    """Applying to several jobs at once must not parse the same CV once per application (slow on local LLMs)."""
    import threading
    import time
    from tests.conftest import build_app
    cl = build_app(tmp_path, file_db=True)
    try:
        calls = {"parse": 0}
        real = LLMEngine.parse_resume

        def slow_parse(self, text):
            calls["parse"] += 1
            time.sleep(0.5)  # a real model takes minutes; both workers must not both start parsing
            return real(self, text)
        monkeypatch.setattr(LLMEngine, "parse_resume", slow_parse)
        with cl.app.app_context():
            cand = Candidate.query.filter(Candidate.email == "candidate2@lires.bh", Candidate.user_id.isnot(None)).one()
            jobs = [JobPosting.query.filter_by(code=c).one().job_id for c in ("BIA-2026-002", "FIN-2026-DA1")]
            ids = []
            for j in jobs:
                a = Application(candidate_id=cand.candidate_id, job_id=j, status="processing", source="platform")
                db.session.add(a)
                db.session.commit()
                ids.append(a.application_id)

        def run(aid):
            with cl.app.app_context():
                from app.services.pipeline import process_application
                process_application(aid)
                db.session.remove()
        threads = [threading.Thread(target=run, args=(i,)) for i in ids]
        [t.start() for t in threads]
        [t.join() for t in threads]
        assert calls["parse"] == 1
        with cl.app.app_context():
            assert all(db.session.get(Application, i).suitability_score is not None for i in ids)
    finally:
        teardown(cl)


def test_interview_stage_only_through_scheduling(c):
    """Setting 'interview' as a plain stage left candidates at 'Interview' with no date, place or invite."""
    h = token(c, "candidate2@lires.bh")
    aid = c.post("/api/me/applications", headers=h, json={"job_id": job_id(c, "BIA-2026-002")}).json["application"]["application_id"]
    gt = token(c, "manager@lires.bh")
    r = c.patch(f"/api/applications/{aid}", headers=gt, json={"status": "interview"})
    assert r.status_code == 400 and "Schedule" in r.json["error"]
    r = c.post("/api/applications/bulk-status", headers=gt, json={"ids": [aid], "status": "interview"})
    assert r.status_code == 400 and "Schedule" in r.json["error"]
    with c.app.app_context():
        assert db.session.get(Application, aid).status == "evaluated"
