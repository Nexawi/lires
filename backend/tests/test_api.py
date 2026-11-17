"""End-to-end API tests (run: cd backend && pytest -q). Uses in-memory SQLite + heuristic engine."""
import io
from pathlib import Path

import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db
from app.seed import seed_all, resume_text, write_pdf, write_docx, SAMPLES
from app.services.llm_engine import LLMEngine


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("uploads")

    class Cfg(TestConfig):
        UPLOAD_DIR = tmp

    app = create_app(Cfg)
    with app.app_context():
        seed_all(app)
    c = app.test_client()
    c.app = app
    c.tmp = tmp
    yield c
    with app.app_context():
        db.drop_all()


def token(client, email, pw="Lires@2026"):
    r = client.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.json
    return {"Authorization": f"Bearer {r.json['access_token']}"}


def test_cost_to_ability_formula():
    assert LLMEngine.compute_cost_to_ability_ratio(1350, 94) == 14.36
    assert LLMEngine.compute_cost_to_ability_ratio(None, 90) is None
    assert LLMEngine.compute_cost_to_ability_ratio(1000, 0) is None


def test_login_and_rbac(client):
    assert client.post("/api/auth/login", json={"email": "manager@lires.bh", "password": "x"}).status_code == 401
    rec = token(client, "recruiter@lires.bh")
    assert client.get("/api/auth/me", headers=rec).json["user"]["role"] == "recruiter"
    # recruiter cannot create jobs or users (server-side RBAC)
    assert client.post("/api/jobs", json={"title": "X"}, headers=rec).status_code == 403
    assert client.post("/api/users", json={}, headers=rec).status_code == 403
    assert client.get("/api/jobs").status_code == 401


def test_job_rubric_validation(client):
    mgr = token(client, "manager@lires.bh")
    bad = {"title": "QA Engineer", "criteria": [{"name": "A", "weight": 50}, {"name": "B", "weight": 30}]}
    r = client.post("/api/jobs", json=bad, headers=mgr)
    assert r.status_code == 400 and "100%" in r.json["error"]
    good = {"title": "QA Engineer", "department": "Engineering", "min_experience": 2,
            "criteria": [{"name": "Testing", "weight": 60, "keywords": ["Testing/TDD", "Python"]},
                         {"name": "Experience", "weight": 40, "type": "experience"}]}
    r = client.post("/api/jobs", json=good, headers=mgr)
    assert r.status_code == 201 and r.json["job"]["code"].startswith("ENG-")
    locked = client.get("/api/jobs", headers=mgr).json["jobs"]
    eng = next(j for j in locked if j["code"] == "CSC-2026-ENG")
    r = client.put(f"/api/jobs/{eng['job_id']}", json={"criteria": good["criteria"]}, headers=mgr)
    assert r.status_code == 409  # locked rubric


def test_upload_pipeline_and_leaderboard(client):
    rec = token(client, "recruiter@lires.bh")
    jobs = client.get("/api/jobs", headers=rec).json["jobs"]
    job = next(j for j in jobs if j["code"] == "CSC-2026-ENG")
    pdf = client.tmp / "sample.pdf"
    write_pdf(resume_text(SAMPLES[0]), pdf)
    docx = client.tmp / "sample.docx"
    write_docx(resume_text(SAMPLES[1]), docx)
    data = {"job_id": str(job["job_id"]),
            "files": [(open(pdf, "rb"), "Rashid_CV.pdf"), (open(docx, "rb"), "Nadia_CV.docx"),
                      (io.BytesIO(b"hello"), "notes.txt"), (io.BytesIO(b"not a pdf at all"), "fake.pdf")]}
    r = client.post("/api/applications/upload", data=data, headers=rec, content_type="multipart/form-data")
    assert r.status_code == 201, r.json
    assert len(r.json["created"]) == 2 and len(r.json["rejected"]) == 2
    ids = ",".join(str(a["application_id"]) for a in r.json["created"])
    polled = client.get(f"/api/applications/poll?ids={ids}", headers=rec).json["items"]
    assert all(p["status"] == "evaluated" for p in polled), polled
    rashid = next(p for p in polled if "Rashid" in p["candidate_name"])
    assert rashid["suitability_score"] > 70 and rashid["cost_to_ability_ratio"] > 0

    lb = client.get(f"/api/applications?job_id={job['job_id']}&sort=rank", headers=rec).json
    ranks = [i["rank"] for i in lb["items"]]
    assert ranks == sorted(ranks)
    scores = [i["suitability_score"] for i in lb["items"]]
    assert scores == sorted(scores, reverse=True)
    detail = client.get(f"/api/applications/{rashid['application_id']}", headers=rec).json["application"]
    assert {"local", "organizational", "market"} <= set(detail["benchmark"])
    assert detail["candidate"]["email"].endswith("@example.bh")


def test_compare_reports_exports(client):
    mgr = token(client, "manager@lires.bh")
    lb = client.get("/api/applications?job_id=1", headers=mgr).json["items"]
    ids = [lb[0]["application_id"], lb[1]["application_id"]]
    r = client.get(f"/api/compare?ids={ids[0]},{ids[1]}", headers=mgr)
    assert r.status_code == 200 and len(r.json["items"]) == 2
    assert client.get(f"/api/compare/export.csv?ids={ids[0]},{ids[1]}", headers=mgr).status_code == 200
    reps = client.get("/api/reports", headers=mgr).json["items"]
    assert reps
    rid = reps[0]["report_id"]
    pdf = client.get(f"/api/reports/{rid}/pdf", headers=mgr)
    assert pdf.status_code == 200 and pdf.data[:4] == b"%PDF"
    assert client.get(f"/api/reports/{rid}/csv", headers=mgr).status_code == 200
    assert client.get("/api/applications/export.csv?job_id=1", headers=mgr).data.decode("utf-8-sig") \
        .startswith("Rank,Candidate")


def test_finalize_immutability(client):
    mgr = token(client, "manager@lires.bh")
    a = client.get("/api/applications?job_id=1", headers=mgr).json["items"][0]
    assert client.post(f"/api/applications/{a['application_id']}/finalize", headers=mgr).status_code == 200
    assert client.post(f"/api/applications/{a['application_id']}/reevaluate", headers=mgr).status_code == 409
    log = client.get("/api/audit", headers=mgr).json["items"]
    assert any(x["action"] == "application.finalized" for x in log)


def test_analytics(client):
    mgr = token(client, "manager@lires.bh")
    d = client.get("/api/analytics?job_id=1", headers=mgr).json
    assert d["kpis"]["resumes_processed"] >= 14
    assert sum(b["count"] for b in d["distribution"]) == d["kpis"]["resumes_processed"]
    assert d["funnel"][0]["count"] >= d["funnel"][-1]["count"]
    assert d["skills_heatmap"]


def test_public_portal(client):
    jobs = client.get("/api/public/jobs").json["jobs"]
    hr = next(j for j in jobs if j["code"] == "HRM-2026-003")
    pdf = client.tmp / "salman.pdf"
    write_pdf(resume_text(SAMPLES[2]), pdf)
    form = {"job_id": str(hr["job_id"]), "name": "Salman Al-Khalifa", "email": "salman@example.bh",
            "consent": "true", "expected_salary": "1100", "file": (open(pdf, "rb"), "salman.pdf")}
    r = client.post("/api/public/apply", data=form, content_type="multipart/form-data")
    assert r.status_code == 201, r.json
    code = r.json["tracking_code"]
    s = client.get(f"/api/public/status?code={code}&email=salman@example.bh").json
    assert s["job_title"] == hr["title"] and "suitability_score" not in s
    assert client.get(f"/api/public/status?code={code}&email=wrong@x.com").status_code == 404
    form["file"] = (open(pdf, "rb"), "salman.pdf")
    assert client.post("/api/public/apply", data=form, content_type="multipart/form-data").status_code == 409


def test_candidate_verification_and_erasure(client):
    mgr = token(client, "manager@lires.bh")
    cands = client.get("/api/candidates?q=Omar", headers=mgr).json["items"]
    cid = cands[0]["candidate_id"]
    r = client.put(f"/api/candidates/{cid}", headers=mgr, json={
        "expected_salary": 1500, "verified": True, "reevaluate": True,
        "skills": [{"skill_name": "React", "proficiency_level": 80}, {"skill_name": "postgres", "proficiency_level": 85}]})
    assert r.status_code == 200
    c = r.json["candidate"]
    assert c["verified"] and {s["skill_name"] for s in c["skills"]} == {"React", "PostgreSQL"}
    assert client.delete(f"/api/candidates/{cid}", headers=mgr).status_code == 200
    assert client.get(f"/api/candidates/{cid}", headers=mgr).status_code == 404


def test_admin_users_and_settings(client):
    adm = token(client, "admin@lires.bh")
    r = client.post("/api/users", headers=adm, json={"name": "New Rec", "email": "new@lires.bh",
                                                     "role": "recruiter", "password": "Password1!"})
    assert r.status_code == 201
    uid = r.json["user"]["user_id"]
    assert client.put(f"/api/users/{uid}", headers=adm, json={"is_active": False}).json["user"]["is_active"] is False
    assert client.post("/api/auth/login", json={"email": "new@lires.bh", "password": "Password1!"}).status_code == 403
    s = client.get("/api/settings", headers=adm).json
    assert s["llm"]["active_engine"] and s["database"]["row_counts"]["applications"] > 0
    r = client.put("/api/settings", headers=adm, json={"OLLAMA_MODEL": "llama3.2:3b"})
    assert r.json["llm"]["model"] == "llama3.2:3b"
