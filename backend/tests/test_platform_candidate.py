"""v2 candidate side: profile + CV (AI never runs on upload), applying (AI runs per application), tracking,
withdrawal, stage notifications, erasure and analytics."""
import pytest

from app.extensions import db
from app.models import (Application, AuditLog, Candidate, EmailOutbox, EvaluationReport, Interview, JobPosting,
                        Notification, User)
from app.services.llm_engine import LLMEngine

from tests.conftest import build_app, cv_file, teardown, token

HIDDEN = {"rank", "cost_to_ability_ratio", "recommendation", "notes", "interview_questions", "benchmark",
          "salary_used", "salary_source", "stage_note", "batch_size"}


def keys_in(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield k
            yield from keys_in(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from keys_in(v)


@pytest.fixture()
def c(tmp_path):
    cl = build_app(tmp_path)
    yield cl
    teardown(cl)


@pytest.fixture()
def spy(monkeypatch):
    calls = {"parse": 0, "evaluate": 0}
    real_parse, real_eval = LLMEngine.parse_resume, LLMEngine.evaluate

    def parse(self, *a, **k):
        calls["parse"] += 1
        return real_parse(self, *a, **k)

    def evaluate(self, *a, **k):
        calls["evaluate"] += 1
        return real_eval(self, *a, **k)
    monkeypatch.setattr(LLMEngine, "parse_resume", parse)
    monkeypatch.setattr(LLMEngine, "evaluate", evaluate)
    return calls


def job_id(cl, code):
    with cl.app.app_context():
        return JobPosting.query.filter_by(code=code).one().job_id


def apply(cl, h, code, **extra):
    return cl.post("/api/me/applications", headers=h, json={"job_id": job_id(cl, code), **extra})


# ------------------------------------------------------------------ Task 5: profile + CV
def test_profile_view(c):
    h = token(c, "candidate@lires.bh")
    p = c.get("/api/me/profile", headers=h).json["profile"]
    assert p["email"] == "candidate@lires.bh" and p["cv"]["version"] == 1 and p["cv"]["filename"]
    assert p["parsed"]["skills"] and 0 < p["completeness"] <= 100  # parsed when they first applied


def test_cv_upload_makes_no_llm_calls(c, spy):
    h = token(c, "candidate2@lires.bh")
    r = c.post("/api/me/cv", headers=h, content_type="multipart/form-data",
               data={"file": cv_file("Fatima Ali", ["SQL", "Power BI"])})
    assert r.status_code == 200, r.json
    assert r.json["profile"]["cv"]["version"] == 2 and r.json["profile"]["cv"]["parsed"] is False
    assert spy == {"parse": 0, "evaluate": 0}
    import io
    r = c.post("/api/me/cv", headers=h, content_type="multipart/form-data", data={"file": (io.BytesIO(b"x"), "a.exe")})
    assert r.status_code == 400 and "Unsupported format" in r.json["error"]
    assert c.get("/api/me/cv", headers=h).status_code == 200


def test_profile_rejects_parsed_field_edits(c):
    h = token(c, "candidate@lires.bh")
    for body in ({"skills": [{"skill_name": "Rust"}]}, {"current_title": "CTO"}, {"years_experience": 20}):
        r = c.put("/api/me/profile", headers=h, json=body)
        assert r.status_code == 400 and "upload a new CV" in r.json["error"], body
    r = c.put("/api/me/profile", headers=h, json={"phone": "+973 3333 4444", "expected_salary": 900,
                                                 "notify_email": False, "location": "Riffa"})
    assert r.status_code == 200 and r.json["profile"]["expected_salary"] == 900
    assert r.json["profile"]["notify_email"] is False
    assert c.put("/api/me/profile", headers=h, json={"expected_salary": 50}).status_code == 400


def test_cv_replaced_mid_pipeline_uses_start_version(c, monkeypatch):
    """Review focus 1: the run finishes on the CV it started with and records that version."""
    from app.services.cv import store_cv
    from werkzeug.datastructures import FileStorage
    h = token(c, "candidate2@lires.bh")
    real_eval = LLMEngine.evaluate

    def evaluate(self, profile, text, job):
        cand = Candidate.query.filter_by(email="candidate2@lires.bh").one()
        buf, name = cv_file("Fatima Ali", ["Kubernetes"])
        assert store_cv(cand, FileStorage(stream=buf, filename=name)) is None
        db.session.commit()
        return real_eval(self, profile, text, job)
    monkeypatch.setattr(LLMEngine, "evaluate", evaluate)
    r = apply(c, h, "FIN-2026-DA1")
    assert r.status_code == 201, r.json
    with c.app.app_context():
        a = db.session.get(Application, r.json["application"]["application_id"])
        cand = a.candidate
        # the score is tied to CV v1; the replacement CV (v2) stays unparsed until the next application uses it
        assert a.cv_version == 1 and cand.cv_version == 2 and cand.parse_cv_version is None
        assert a.status == "evaluated" and a.suitability_score is not None


def test_registered_candidate_never_deduped(c):
    gt = token(c, "recruiter@lires.bh")
    # Gulf Tech uploads a CV for someone who uses the same email as a registered candidate
    from tests.conftest import make_cv
    import io
    c.post("/api/applications/upload", headers=gt, content_type="multipart/form-data",
           data={"job_id": str(job_id(c, "HRM-2026-003")),
                 "files": [(io.BytesIO(make_cv("Fatima Ali", ["SQL"]).replace(b"fatima@example.bh", b"candidate2@lires.bh")), "f.pdf")]})
    h = token(c, "candidate2@lires.bh")
    assert apply(c, h, "CSC-2026-ENG").status_code == 201
    with c.app.app_context():
        acct = Candidate.query.filter(Candidate.user_id.isnot(None), Candidate.email == "candidate2@lires.bh").one()
        assert acct.applications and all(a.candidate_id == acct.candidate_id for a in acct.applications)


def test_delete_me_erases_everything_including_finalized(c):
    h = token(c, "candidate@lires.bh")
    gt = token(c, "manager@lires.bh")
    with c.app.app_context():
        cand = Candidate.query.filter_by(email="candidate@lires.bh", company_id=None).one()
        uid, cid, path = cand.user_id, cand.candidate_id, cand.resume_path
        app_ids = [a.application_id for a in cand.applications]
        gt_app = next(a for a in cand.applications if a.job.company.name == "Gulf Tech Solutions"
                      and a.suitability_score is not None)
        job = gt_app.job_id
    assert c.post(f"/api/applications/{gt_app.application_id}/finalize", headers=gt).status_code == 200
    assert c.delete("/api/me", headers=h, json={"password": "wrong"}).status_code == 400
    r = c.delete("/api/me", headers=h, json={"password": "Lires@2026"})
    assert r.status_code == 200 and r.json["deleted"] is True
    from pathlib import Path
    assert not Path(path).exists()
    with c.app.app_context():
        assert db.session.get(User, uid) is None and db.session.get(Candidate, cid) is None
        assert Application.query.filter(Application.application_id.in_(app_ids)).count() == 0
        assert EvaluationReport.query.filter(EvaluationReport.application_id.in_(app_ids)).count() == 0
        assert Interview.query.filter(Interview.application_id.in_(app_ids)).count() == 0
        assert Notification.query.filter_by(user_id=uid).count() == 0
        assert EmailOutbox.query.filter_by(to_user_id=uid).count() == 0
        rows = AuditLog.query.filter_by(action="account.erased").all()
        assert rows and any(r.details.get("finalized_hashes") for r in rows)
        assert all("email" not in r.details for r in rows)
        ranks = sorted(a.rank for a in JobPosting.query.get(job).applications if a.rank is not None)
        assert ranks == list(range(1, len(ranks) + 1))


# ------------------------------------------------------------------ Task 6: board, apply, track, withdraw
def test_public_jobs_only_approved_companies(client):
    jobs = client.get("/api/public/jobs").json["jobs"]
    names = {j["company_name"] for j in jobs}
    assert names == {"Gulf Tech Solutions", "Bahrain FinServe"}
    assert all(j["title"] != "Operations Associate" for j in jobs)


def test_portal_endpoints_removed(client):
    r = client.post("/api/public/apply", data={})
    assert r.status_code == 404 and r.is_json
    assert client.get("/api/public/status?code=X&email=y").status_code == 404


def test_apply_flow_runs_ai_once_and_notifies(c, spy):
    h = token(c, "candidate2@lires.bh")
    r = apply(c, h, "BIA-2026-002")
    assert r.status_code == 201, r.json
    assert spy == {"parse": 1, "evaluate": 1}
    assert apply(c, h, "FIN-2026-DA1").status_code == 201
    assert spy == {"parse": 1, "evaluate": 2}  # parsed once per CV version, scored once per job
    items = c.get("/api/me/applications", headers=h).json["items"]
    assert len(items) == 2 and all(i["score"] is not None for i in items)
    assert not HIDDEN & set(keys_in(items))
    detail = c.get(f"/api/me/applications/{items[0]['application_id']}", headers=h).json["application"]
    assert detail["criteria"] and detail["summary"] is not None and not HIDDEN & set(keys_in(detail))
    assert [t["status"] for t in detail["timeline"]][:2] == ["received", "processing"]
    with c.app.app_context():
        titles = [n.title for n in Notification.query.all()]
        assert any(t.startswith("New applicant for") for t in titles)
        assert any("scored" in t for t in titles)
        u = User.query.filter_by(email="candidate2@lires.bh").one()
        mine = [n.title for n in Notification.query.filter_by(user_id=u.user_id)]
        assert any(t.startswith("Application received") for t in mine)
        assert any("under review" in t for t in mine)
        assert EmailOutbox.query.filter_by(to_email="candidate2@lires.bh").count() >= 4


def test_reapply_after_cv_change_uses_new_cv(c, spy):
    h = token(c, "candidate2@lires.bh")
    apply(c, h, "BIA-2026-002")
    c.post("/api/me/cv", headers=h, content_type="multipart/form-data", data={"file": cv_file("Fatima Ali", ["R"])})
    apply(c, h, "FIN-2026-DA1")
    assert spy["parse"] == 2


def test_apply_guards(c):
    h = token(c, "candidate2@lires.bh")
    assert apply(c, h, "BIA-2026-002").status_code == 201
    r = apply(c, h, "BIA-2026-002")
    assert r.status_code == 409 and "already applied" in r.json["error"]
    with c.app.app_context():
        JobPosting.query.filter_by(code="HRM-2026-003").one().status = "closed"
        db.session.commit()
    assert apply(c, h, "HRM-2026-003").status_code == 400
    assert apply(c, h, "PSW-2026-001").status_code == 400  # pending company's draft
    assert apply(c, h, "BIA-2026-002", expected_salary=5).status_code == 400
    reg = c.post("/api/auth/register/candidate", content_type="multipart/form-data", data={
        "name": "New Person", "email": "new@x.bh", "password": "Password1", "consent": "true",
        "file": cv_file("New Person")})
    hn = {"Authorization": f"Bearer {reg.json['access_token']}"}
    r = apply(c, hn, "CSC-2026-ENG")
    assert r.status_code == 403 and "Verify your email" in r.json["error"]


def test_company_sees_platform_applicant_ranked(c):
    h = token(c, "candidate2@lires.bh")
    aid = apply(c, h, "BIA-2026-002").json["application"]["application_id"]
    gt = token(c, "manager@lires.bh")
    items = c.get(f"/api/applications?job_id={job_id(c, 'BIA-2026-002')}&per_page=200", headers=gt).json["items"]
    me = next(i for i in items if i["application_id"] == aid)
    assert isinstance(me["rank"], int) and me["source"] == "platform"
    assert me["evaluation"]["recommendation"]["verdict"]


def test_stage_change_notifies_candidate_once(c):
    h = token(c, "candidate2@lires.bh")
    aid = apply(c, h, "BIA-2026-002").json["application"]["application_id"]
    gt = token(c, "manager@lires.bh")
    with c.app.app_context():
        uid = User.query.filter_by(email="candidate2@lires.bh").one().user_id

    def n_short():
        with c.app.app_context():
            return Notification.query.filter_by(user_id=uid, type="stage.shortlisted").count()
    assert c.patch(f"/api/applications/{aid}", headers=gt, json={"status": "shortlisted"}).status_code == 200
    assert n_short() == 1
    c.patch(f"/api/applications/{aid}", headers=gt, json={"status": "shortlisted"})
    assert n_short() == 1
    c.post("/api/applications/bulk-status", headers=gt, json={"ids": [aid], "status": "rejected"})
    with c.app.app_context():
        assert Notification.query.filter_by(user_id=uid, type="stage.rejected").count() == 1
        assert EmailOutbox.query.filter(EmailOutbox.to_email == "candidate2@lires.bh",
                                        EmailOutbox.subject.contains("Update on your application")).count() == 1
    tl = c.get(f"/api/me/applications/{aid}", headers=h).json["application"]["timeline"]
    assert [t["status"] for t in tl][-2:] == ["shortlisted", "rejected"]
    assert c.patch(f"/api/applications/{aid}", headers=gt, json={"status": "withdrawn"}).status_code == 400


def test_withdraw_and_reapply(c):
    h = token(c, "candidate2@lires.bh")
    aid = apply(c, h, "BIA-2026-002").json["application"]["application_id"]
    r = c.post(f"/api/me/applications/{aid}/withdraw", headers=h)
    assert r.status_code == 200 and r.json["application"]["status"] == "withdrawn"
    gt = token(c, "manager@lires.bh")
    with c.app.app_context():
        a = db.session.get(Application, aid)
        assert a.rank is None
        ranks = sorted(x.rank for x in a.job.applications if x.rank is not None)
        assert ranks == list(range(1, len(ranks) + 1))
        assert Notification.query.filter(Notification.title.contains("withdrew")).count() >= 1
    assert c.patch(f"/api/applications/{aid}", headers=gt, json={"status": "shortlisted"}).status_code == 409
    r = apply(c, h, "BIA-2026-002")
    assert r.status_code == 201 and r.json["application"]["application_id"] == aid
    assert r.json["application"]["status"] == "evaluated"


def test_withdraw_cancels_future_interviews(c):
    h = token(c, "candidate@lires.bh")
    with c.app.app_context():
        iv = Interview.query.first()
        aid, ivid = iv.application_id, iv.interview_id
    assert c.post(f"/api/me/applications/{aid}/withdraw", headers=h).status_code == 200
    with c.app.app_context():
        assert db.session.get(Interview, ivid).status == "cancelled"
        assert EmailOutbox.query.filter(EmailOutbox.ics.contains("METHOD:CANCEL")).count() == 1


def test_rescore_does_not_renotify_candidate(c):
    h = token(c, "candidate2@lires.bh")
    apply(c, h, "BIA-2026-002")
    with c.app.app_context():
        uid = User.query.filter_by(email="candidate2@lires.bh").one().user_id
        before = Notification.query.filter_by(user_id=uid).count()
    gt = token(c, "manager@lires.bh")
    assert c.post(f"/api/jobs/{job_id(c, 'BIA-2026-002')}/rescore", headers=gt).status_code == 200
    with c.app.app_context():
        assert Notification.query.filter_by(user_id=uid).count() == before


def test_apply_rate_limited(c):
    h = token(c, "candidate2@lires.bh")
    c.app.config["RATE_LIMIT_APPLY"] = (2, 600)
    codes = [apply(c, h, code).status_code for code in ("BIA-2026-002", "FIN-2026-DA1", "CSC-2026-ENG")]
    assert codes == [201, 201, 429]


def test_typed_name_kept_after_parsing(c):
    reg = c.post("/api/auth/register/candidate", content_type="multipart/form-data", data={
        "name": "Sayed Kadhem", "email": "sk@example.bh", "password": "Password1", "consent": "true",
        "file": cv_file("Totally Different Name", ["Python"])})
    with c.app.app_context():
        u = User.query.filter_by(email="sk@example.bh").one()
        u.email_verified = True
        db.session.commit()
    hk = {"Authorization": f"Bearer {reg.json['access_token']}"}
    assert apply(c, hk, "CSC-2026-ENG").status_code == 201
    assert c.get("/api/me/profile", headers=hk).json["profile"]["name"] == "Sayed Kadhem"
