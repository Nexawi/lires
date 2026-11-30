"""v2: every company sees only its own data (tenant isolation), the platform admin sees no HR data."""
import pytest

from app.extensions import db
from app.models import Application, Candidate, Company, EvaluationReport, Interview, JobPosting

from tests.conftest import token


@pytest.fixture(scope="module")
def ids(client):
    with client.app.app_context():
        gt = Company.query.filter_by(name="Gulf Tech Solutions").one()
        job = JobPosting.query.filter_by(code="CSC-2026-ENG").one()
        apps = [a for a in job.applications if a.suitability_score is not None and a.candidate.company_id]
        cand = apps[0].candidate
        rep = EvaluationReport.query.filter_by(application_id=apps[0].application_id).one()
        iv = Interview.query.first()
        return {"company": gt.company_id, "job": job.job_id, "app": apps[0].application_id,
                "app2": apps[1].application_id, "cand": cand.candidate_id, "rep": rep.report_id,
                "iv": iv.interview_id, "names": {a.candidate.name for a in apps}}


@pytest.fixture(scope="module")
def fs(client):
    return token(client, "manager@finserve.bh")


FOREIGN = [
    ("get", "/api/jobs/{job}"), ("put", "/api/jobs/{job}"), ("post", "/api/jobs/{job}/lock"),
    ("delete", "/api/jobs/{job}"), ("post", "/api/jobs/{job}/rescore"),
    ("get", "/api/applications/{app}"), ("patch", "/api/applications/{app}"),
    ("post", "/api/applications/{app}/reevaluate"), ("post", "/api/applications/{app}/finalize"),
    ("delete", "/api/applications/{app}"), ("post", "/api/applications/{app}/report"),
    ("get", "/api/candidates/{cand}"), ("put", "/api/candidates/{cand}"), ("delete", "/api/candidates/{cand}"),
    ("get", "/api/candidates/{cand}/resume"),
    ("get", "/api/reports/{rep}"), ("get", "/api/reports/{rep}/pdf"), ("get", "/api/reports/{rep}/csv"),
    ("get", "/api/reports/{rep}/json"),
    ("put", "/api/interviews/{iv}"), ("post", "/api/interviews/{iv}/cancel"),
    ("post", "/api/interviews/{iv}/complete"), ("post", "/api/applications/{app}/interviews"),
]


@pytest.mark.parametrize("method,path", FOREIGN)
def test_foreign_ids_return_404(client, ids, fs, method, path):
    r = getattr(client, method)(path.format(**ids), headers=fs, json={})
    assert r.status_code == 404, (path, r.status_code, r.json)


def test_compare_with_foreign_ids_finds_nothing(client, ids, fs):
    r = client.get(f"/api/compare?ids={ids['app']},{ids['app2']}", headers=fs)
    assert r.status_code == 400 and "at least two" in r.json["error"]


def test_lists_only_show_own_company(client, ids, fs):
    with client.app.app_context():
        fin = Company.query.filter_by(name="Bahrain FinServe").one()
        fs_jobs = {j.job_id for j in JobPosting.query.filter_by(company_id=fin.company_id)}
    assert {j["job_id"] for j in client.get("/api/jobs", headers=fs).json["jobs"]} <= fs_jobs
    items = client.get("/api/applications?per_page=200", headers=fs).json["items"]
    assert items and all(i["job_id"] in fs_jobs for i in items)
    assert ids["cand"] not in {c["candidate_id"] for c in client.get("/api/candidates", headers=fs).json["items"]}
    assert all(r["application_id"] != ids["app"] for r in client.get("/api/reports", headers=fs).json["items"])
    assert {b["job_id"] for b in client.get("/api/analytics", headers=fs).json["by_job"]} <= fs_jobs
    assert client.get(f"/api/applications/poll?ids={ids['app']}", headers=fs).json["items"] == []
    assert all(r["job_id"] in fs_jobs for r in client.get("/api/applications/recent", headers=fs).json["items"])
    csv = client.get("/api/applications/export.csv", headers=fs).data.decode()
    assert "Senior Full Stack Engineer" not in csv
    r = client.post("/api/applications/bulk-status", json={"ids": [ids["app"]], "status": "hold"}, headers=fs)
    assert r.json["updated"] == 0
    assert client.get(f"/api/jobs/{ids['job']}/applications/count", headers=fs).status_code == 404


def test_upload_to_foreign_job_rejected(client, ids, fs):
    from tests.conftest import cv_file
    r = client.post("/api/applications/upload", headers=fs, content_type="multipart/form-data",
                    data={"job_id": str(ids["job"]), "files": [cv_file("Spy Person")]})
    assert r.status_code == 400 and "valid job" in r.json["error"]


def test_admin_has_no_hr_data_access(client):
    adm = token(client, "admin@lires.bh")
    for path in ("/api/applications", "/api/candidates", "/api/reports", "/api/analytics", "/api/jobs"):
        assert client.get(path, headers=adm).status_code == 403, path
    users = client.get("/api/users", headers=adm).json["users"]
    assert {u["company"]["name"] for u in users if u["company"]} >= {"Gulf Tech Solutions", "Bahrain FinServe"}


def test_manager_sees_only_own_company_users(client, fs):
    users = client.get("/api/users", headers=fs).json["users"]
    assert {u["email"] for u in users} == {"manager@finserve.bh"}
    r = client.post("/api/users", headers=fs, json={"name": "New Rec", "email": "rec@finserve.bh",
                                                    "role": "admin", "password": "Password1"})
    assert r.status_code == 400
    r = client.post("/api/users", headers=fs, json={"name": "New Rec", "email": "rec@finserve.bh",
                                                    "role": "recruiter", "password": "Password1"})
    assert r.status_code == 201 and r.json["user"]["company"]["name"] == "Bahrain FinServe"
    gt_mgr_id = next(u["user_id"] for u in client.get("/api/users", headers=token(client, "manager@lires.bh")).json["users"]
                     if u["email"] == "recruiter@lires.bh")
    assert client.put(f"/api/users/{gt_mgr_id}", headers=fs, json={"is_active": False}).status_code == 404


def test_audit_log_scoped(client, fs):
    rows = client.get("/api/audit", headers=fs).json["items"]
    with client.app.app_context():
        fin = Company.query.filter_by(name="Bahrain FinServe").one().company_id
    assert all(r["company_id"] == fin for r in rows)
    assert client.get("/api/audit", headers=token(client, "recruiter@lires.bh")).status_code == 403


def test_org_benchmark_is_company_scoped(client, ids):
    gt = token(client, "manager@lires.bh")
    pop = client.get(f"/api/applications/{ids['app']}", headers=gt).json["application"]["benchmark"]["organizational"]["population"]
    with client.app.app_context():
        n = (Application.query.join(JobPosting).filter(JobPosting.company_id == ids["company"],
                                                       Application.suitability_score.isnot(None)).count())
    assert pop == n


def test_registered_candidate_profile_is_read_only_for_company(client):
    gt = token(client, "manager@lires.bh")
    with client.app.app_context():
        cid = Candidate.query.filter(Candidate.user_id.isnot(None), Candidate.email == "candidate@lires.bh").one().candidate_id
    assert client.get(f"/api/candidates/{cid}", headers=gt).status_code == 200  # applied to Gulf Tech
    r = client.put(f"/api/candidates/{cid}", headers=gt, json={"current_title": "CEO"})
    assert r.status_code == 403 and "own profile" in r.json["error"]


def test_suspended_company_blocked(client, fs):
    with client.app.app_context():
        fin = Company.query.filter_by(name="Bahrain FinServe").one()
        fin.status = "suspended"
        db.session.commit()
    try:
        r = client.get("/api/jobs", headers=fs)
        assert r.status_code == 403 and "suspended" in r.json["error"]
        assert all(j["code"] != "FIN-2026-DA1" for j in client.get("/api/public/jobs").json["jobs"])
        r = client.post("/api/auth/login", json={"email": "manager@finserve.bh", "password": "Lires@2026"})
        assert r.status_code == 403 and "suspended" in r.json["error"]
    finally:
        with client.app.app_context():
            fin = Company.query.filter_by(name="Bahrain FinServe").one()
            fin.status = "approved"
            db.session.commit()


def test_ranking_unchanged_after_scoping(client, ids):
    gt = token(client, "manager@lires.bh")
    items = client.get(f"/api/applications?job_id={ids['job']}&sort=rank&per_page=200", headers=gt).json["items"]
    ranked = [i for i in items if i["rank"] is not None]
    assert [i["rank"] for i in ranked] == list(range(1, len(ranked) + 1))
    for a, b in zip(ranked, ranked[1:]):
        assert (a["suitability_score"], -(a["cost_to_ability_ratio"] or 1e9)) >= \
               (b["suitability_score"], -(b["cost_to_ability_ratio"] or 1e9))


def test_admin_can_read_market_benchmarks_for_settings(client):
    assert client.get("/api/benchmarks", headers=token(client, "admin@lires.bh")).status_code == 200
