"""Pool reference ranges served to the redesigned recruiter pages (frontend redesign, Task 11).

The "normal range" of a job's applicant pool is the middle half of its scores (quartiles, linear interpolation),
the same rule the frontend's poolStats uses, so a figure counted on the server matches the bar drawn in the browser."""
import json

import pytest

from app.extensions import db
from app.models import Application, Interview, JobPosting, User, utcnow
from app.services.pool import pool_stats
from tests.conftest import build_app, teardown, token
from tests.test_query_counts import RECRUITER, _add_applications, _company_job, _count


@pytest.fixture(scope="module")
def c(tmp_path_factory):
    client = build_app(tmp_path_factory.mktemp("pool"))
    yield client
    teardown(client)


def test_pool_stats_matches_frontend_rule():
    assert pool_stats([90, 50, 70, None, 60, 80]) == {"n": 5, "p25": 60.0, "median": 70.0, "p75": 80.0}
    assert pool_stats([62.5, 70, 71, 88]) == {"n": 4, "p25": 68.1, "median": 70.5, "p75": 75.3}
    assert pool_stats([50, 60, 70]) is None
    assert pool_stats([]) is None


def _job_scores(c, job_id):
    with c.app.app_context():
        return sorted(a.suitability_score for a in Application.query.filter_by(job_id=job_id)
                      if a.suitability_score is not None and a.status != "withdrawn")


def test_leaderboard_returns_whole_pool_whatever_the_filters(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    _add_applications(c, job_id, 6)
    r = c.get(f"/api/applications?job_id={job_id}&min_score=99&per_page=5", headers=h).get_json()
    assert sorted(r["pool"]) == _job_scores(c, job_id)
    assert all(i["suitability_score"] >= 99 for i in r["items"])


def test_jobs_carry_range_counts(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    jobs = {j["job_id"]: j for j in c.get("/api/jobs", headers=h).get_json()["jobs"]}
    j = jobs[job_id]
    scores = _job_scores(c, job_id)
    p = pool_stats(scores)
    assert j["pool"] == p
    assert j["above_range_count"] == sum(1 for s in scores if s > p["p75"])
    assert j["in_range_count"] == sum(1 for s in scores if p["p25"] <= s <= p["p75"])


def test_application_detail_has_pools_and_events(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    with c.app.app_context():
        aid = Application.query.filter(Application.job_id == job_id,
                                       Application.suitability_score.isnot(None)).first().application_id
    a = c.get(f"/api/applications/{aid}", headers=h).get_json()["application"]
    assert sorted(a["pool"]["score"]) == _job_scores(c, job_id)
    assert "Python" in a["pool"]["criteria"] and all(isinstance(x, (int, float)) for x in a["pool"]["criteria"]["Python"])
    assert isinstance(a["pool"]["car"], list)
    assert a["events"] and {"status", "label", "at"} <= set(a["events"][0])


def test_overview_figures(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    with c.app.app_context():
        app = Application.query.filter_by(job_id=job_id, status="evaluated").first()
        db.session.add(Interview(application_id=app.application_id, scheduled_at=utcnow().replace(microsecond=0)
                                 + __import__("datetime").timedelta(days=3), status="scheduled", mode="onsite"))
        db.session.commit()
    o = c.get("/api/analytics", headers=h).get_json()["overview"]
    assert o["interviews_next_7d"] >= 1
    assert isinstance(o["new_this_week"], int)
    att = o["needs_attention"]
    assert 0 < len(att) <= 8
    assert [x["submitted_at"] for x in att] == sorted(x["submitted_at"] for x in att)
    with c.app.app_context():
        company = User.query.filter_by(email=RECRUITER).one().company_id
        jobs = JobPosting.query.filter_by(company_id=company).all()
        expected = 0
        for j in jobs:
            s = [a.suitability_score for a in j.applications if a.suitability_score is not None and a.status != "withdrawn"]
            p = pool_stats(s)
            expected += sum(1 for x in s if p and x > p["p75"])
    assert o["above_range"] == expected
    first = att[0]
    assert {"application_id", "candidate_id", "candidate_name", "job_title", "score", "band", "submitted_at"} <= set(first)


def test_jobs_query_budget(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    c.get("/api/jobs", headers=h)
    before, _ = _count(c, "/api/jobs", h)
    _add_applications(c, job_id, 10)
    after, _ = _count(c, "/api/jobs", h)
    assert after == before and after <= 6, (before, after)


def test_compare_carries_the_job_pool(c):
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    with c.app.app_context():
        ids = [a.application_id for a in Application.query.filter(Application.job_id == job_id,
                                                                   Application.suitability_score.isnot(None)).limit(3)]
    r = c.get(f"/api/compare?ids={','.join(map(str, ids))}", headers=h).get_json()
    assert r["pool"]["job_id"] == job_id
    assert sorted(r["pool"]["score"]) == _job_scores(c, job_id)
    assert "Python" in r["pool"]["criteria"]
    assert all({"id", "score", "salary", "car"} <= set(p) for p in r["pool"]["points"])


def test_candidate_view_carries_the_pass_mark(c):
    h = token(c, "candidate@lires.bh")
    items = c.get("/api/me/applications", headers=h).get_json()["items"]
    assert items
    with c.app.app_context():
        for it in items:
            assert it["job"]["threshold"] == db.session.get(JobPosting, it["job"]["job_id"]).threshold
        assert not any(k in it for k in ("pool", "rank", "percentile", "cost_to_ability_ratio"))
    raw = json.dumps(items)
    assert not any(k in raw for k in ('"organizational"', '"advanced"', '"company_avg"', '"percentile"'))


def test_another_companys_job_pool_is_not_served(c):
    h = token(c, RECRUITER)
    with c.app.app_context():
        mine = User.query.filter_by(email=RECRUITER).one().company_id
        other = JobPosting.query.filter(JobPosting.company_id != mine).first().job_id
    r = c.get(f"/api/applications?job_id={other}", headers=h).get_json()
    assert r["pool"] == [] and r["items"] == []
