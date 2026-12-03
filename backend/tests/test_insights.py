"""Insights page data: the pipeline as flows for a Sankey diagram, and each job's pool range (Insights, Dec 2026)."""
import pytest

from app.models import Application, JobPosting, User
from app.services.pool import pool_stats
from tests.conftest import build_app, teardown, token
from tests.test_query_counts import RECRUITER, _company_job


@pytest.fixture(scope="module")
def c(tmp_path_factory):
    client = build_app(tmp_path_factory.mktemp("ins"))
    yield client
    teardown(client)


def _flow_totals(flow):
    into, out = {}, {}
    for f in flow:
        assert f["value"] > 0
        out[f["source"]] = out.get(f["source"], 0) + f["value"]
        into[f["target"]] = into.get(f["target"], 0) + f["value"]
    return into, out


@pytest.mark.parametrize("scope", ["org", "job"])
def test_pipeline_flow_conserves_applications(c, scope):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    q = "" if scope == "org" else f"?job_id={job_id}"
    d = c.get(f"/api/analytics{q}", headers=h).get_json()
    flow = d["flow"]
    into, out = _flow_totals(flow)
    with c.app.app_context():
        company = User.query.filter_by(email=RECRUITER).one().company_id
        apps = Application.query.join(JobPosting).filter(JobPosting.company_id == company)
        if scope == "job":
            apps = apps.filter(Application.job_id == job_id)
        apps = apps.all()
        scored = [a for a in apps if a.suitability_score is not None]
        above = [a for a in scored if a.suitability_score >= (a.job.threshold or 75)]
    assert out["Applied"] == len(apps)
    assert into.get("Scored", 0) == len(scored)
    assert into.get("At or above the pass mark", 0) == len(above)
    # every scored application continues to exactly one current stage
    assert out.get("At or above the pass mark", 0) == len(above)
    assert out.get("Below the pass mark", 0) == len(scored) - len(above)


def test_jobs_comparison_carries_each_pool(c):
    h = token(c, RECRUITER)
    d = c.get("/api/analytics", headers=h).get_json()
    with c.app.app_context():
        for row in d["by_job"]:
            job = JobPosting.query.get(row["job_id"])
            scores = [a.suitability_score for a in job.applications if a.suitability_score is not None and a.status != "withdrawn"]
            assert row["pool"] == pool_stats(scores)
