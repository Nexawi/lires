"""Comparison detail on every level (plan 2026-12-03-detailed-comparisons): the job, the company and the market."""
import json
import statistics

import pytest

from app.extensions import db
from app.models import Application, JobPosting, SkillProfile, User
from app.services.pool import pool_scores, pool_stats
from tests.conftest import build_app, teardown, token
from tests.test_query_counts import RECRUITER, _company_job


@pytest.fixture(scope="module")
def c(tmp_path_factory):
    client = build_app(tmp_path_factory.mktemp("levels"))
    yield client
    teardown(client)


def _h(c):
    """Sign in once per module: the sign-in rate limit counts every test's logins."""
    if not hasattr(c, "_rec_headers"):
        c._rec_headers = token(c, RECRUITER)
    return c._rec_headers


def _detail(c, aid):
    r = c.get(f"/api/applications/{aid}", headers=_h(c)).get_json()
    return r["application"]["benchmark"]


def _scored(c, job_id):
    with c.app.app_context():
        return [a.application_id for a in Application.query.filter(
            Application.job_id == job_id, Application.suitability_score.isnot(None),
            Application.status != "withdrawn").order_by(Application.application_id)]


def test_job_level_detail(c):
    job_id = _company_job(c)
    aid = _scored(c, job_id)[0]
    b = _detail(c, aid)
    loc = b["local"]
    with c.app.app_context():
        job = db.session.get(JobPosting, job_id)
        app = db.session.get(Application, aid)
        scores = pool_scores(job.applications)
        st = pool_stats(scores)
        score, threshold = app.suitability_score, job.threshold
        salary, car = app.salary_used, app.cost_to_ability_ratio
        top = max(a.suitability_score for a in job.applications if a.suitability_score is not None)
    assert (loc["p25"], loc["p75"]) == ((st["p25"], st["p75"]) if st else (None, None))
    assert loc["threshold"] == threshold
    assert loc["gap_to_top"] == round(top - score, 1)
    assert loc["gap_to_threshold"] == round(score - threshold, 1)
    assert loc["car"] == car
    row = loc["criteria"][0]
    assert {"weight", "batch_median", "p25", "p75"} <= set(row)
    assert isinstance(row["weight"], (int, float))
    assert b["market"]["salary_used"] == salary and b["market"]["car"] == car


def test_job_level_detail_without_salary(c):
    job_id = _company_job(c)
    aid = _scored(c, job_id)[1]
    with c.app.app_context():
        a = db.session.get(Application, aid)
        a.salary_used, a.cost_to_ability_ratio = None, None
        db.session.commit()
    b = _detail(c, aid)
    assert b["market"]["salary_used"] is None and b["market"]["car"] is None
    assert b["market"]["salary_delta_pct"] is None and b["local"]["car"] is None


def _company_id(c):
    with c.app.app_context():
        return User.query.filter_by(email=RECRUITER).one().company_id


def _company_apps(cid):
    return (Application.query.join(JobPosting).filter(JobPosting.company_id == cid,
            Application.suitability_score.isnot(None), Application.status != "withdrawn")
            .order_by(Application.application_id).all())


def test_company_level_detail(c):
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    org = _detail(c, aid)["organizational"]
    assert {"org_median", "p25", "p75", "advanced", "hired", "criteria", "skills"} <= set(org)
    with c.app.app_context():
        apps = _company_apps(cid)
        me = db.session.get(Application, aid)
        st = pool_stats([a.suitability_score for a in apps])
        name = me.evaluation_json["criteria"][0]["name"]
        vals = [cr["score"] for a in apps for cr in (a.evaluation_json or {}).get("criteria", []) if cr["name"] == name]
        top_skill = sorted(me.candidate.skills, key=lambda s: -(s.proficiency_level or 0))[0].skill_name
        people = {a.candidate_id for a in apps}
        holders = {s.candidate_id: s.proficiency_level for s in SkillProfile.query.filter(
            SkillProfile.skill_name == top_skill, SkillProfile.candidate_id.in_(people))}
    assert (org["org_median"], org["p25"], org["p75"]) == (st["median"], st["p25"], st["p75"])
    crit = org["criteria"][0]
    assert crit["name"] == name and crit["count"] == len(vals)
    assert crit["company_avg"] == (round(statistics.mean(vals), 1) if len(vals) >= 4 else None)
    sk = org["skills"][0]
    assert sk["skill"] == top_skill and sk["population"] == len(people) and sk["holders"] == len(holders)
    assert sk["company_avg"] == (round(statistics.mean(holders.values()), 1) if len(holders) >= 4 else None)


def test_company_detail_ignores_other_companies(c):
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    before = _detail(c, aid)["organizational"]
    with c.app.app_context():
        mine = {a.candidate_id for a in _company_apps(cid)}
        other = next(a for a in Application.query.join(JobPosting).filter(
            JobPosting.company_id != cid, Application.suitability_score.isnot(None)) if a.candidate_id not in mine)
        name = before["criteria"][0]["name"]
        ev = dict(other.evaluation_json or {})
        ev["criteria"] = list(ev.get("criteria", [])) + [{"name": name, "score": 0, "weight": 10}]
        other.evaluation_json = ev
        for s in before["skills"]:
            db.session.add(SkillProfile(candidate_id=other.candidate_id, skill_name=s["skill"], proficiency_level=0))
        db.session.commit()
    after = _detail(c, aid)["organizational"]
    assert after["criteria"] == before["criteria"] and after["skills"] == before["skills"]


def _set_statuses(c, cid, aid, hired_others: int, shortlisted_others: list[float] | None = None):
    with c.app.app_context():
        apps = [a for a in _company_apps(cid) if a.application_id != aid]
        for a in apps:
            a.status = "evaluated"
        me = db.session.get(Application, aid)
        me.status = "hired"
        picked = apps[:len(shortlisted_others or [])]
        for a, s in zip(picked, shortlisted_others or []):
            a.status, a.suitability_score = "shortlisted", s
        for a in apps[len(picked):len(picked) + hired_others]:
            a.status = "hired"
        db.session.commit()
        return [a.suitability_score for a in apps[len(picked):len(picked) + hired_others]]


def test_moved_forward_excludes_self(c):
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    _set_statuses(c, cid, aid, hired_others=0, shortlisted_others=[60.0, 70.0, 80.0, 90.0])
    org = _detail(c, aid)["organizational"]
    assert org["advanced"] == {"count": 4, "avg": 75.0}
    assert org["hired"] == {"count": 0, "avg": None}


def test_small_groups_are_null(c):
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    _set_statuses(c, cid, aid, hired_others=2)
    assert _detail(c, aid)["organizational"]["hired"] == {"count": 2, "avg": None}


def test_market_estimated_salary_is_marked(c):
    """With no salary on the CV the pipeline uses the market median; the comparison must say so (review finding 1)."""
    aid = _scored(c, _company_job(c))[2]
    with c.app.app_context():
        a = db.session.get(Application, aid)
        a.salary_used, a.salary_source = 1000.0, "market"
        db.session.commit()
    assert _detail(c, aid)["market"]["salary_source"] == "market"


def test_same_person_is_never_in_their_own_comparison_group(c):
    """Another application by the same candidate at the company is not part of 'moved forward' (review finding 5)."""
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    _set_statuses(c, cid, aid, hired_others=0, shortlisted_others=[60.0, 70.0, 80.0, 90.0])
    with c.app.app_context():
        me = db.session.get(Application, aid)
        other_job = JobPosting.query.filter(JobPosting.company_id == cid, JobPosting.job_id != me.job_id).first()
        db.session.add(Application(candidate_id=me.candidate_id, job_id=other_job.job_id, suitability_score=10.0,
                                   status="shortlisted", source="recruiter", evaluation_json={"criteria": []}))
        db.session.commit()
    assert _detail(c, aid)["organizational"]["advanced"] == {"count": 4, "avg": 75.0}


def test_a_malformed_criterion_does_not_break_the_company(c):
    """One bad evaluation elsewhere in the company must not stop every comparison there (review finding 10)."""
    cid = _company_id(c)
    aid = _scored(c, _company_job(c))[0]
    with c.app.app_context():
        other = next(a for a in _company_apps(cid) if a.application_id != aid)
        other.evaluation_json = {**(other.evaluation_json or {}), "criteria": [{"score": 50}, {"name": "X"}, "junk", None]}
        db.session.commit()
    r = c.get(f"/api/applications/{aid}", headers=_h(c))
    assert r.status_code == 200 and r.get_json()["application"]["benchmark"]["organizational"]["criteria"]


def test_job_scores_travel_with_the_comparison(c):
    """A stored report keeps the job's scores, so its histogram matches its other figures (review finding 2)."""
    job_id = _company_job(c)
    aid = _scored(c, job_id)[0]
    with c.app.app_context():
        expected = sorted(pool_scores(db.session.get(JobPosting, job_id).applications))
    assert _detail(c, aid)["local"]["scores"] == expected
