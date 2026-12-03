"""Query budgets for the list endpoints (frontend redesign, Task 1).

Against Supabase every SQL query is a network round trip, so a page that issues one query per row gets slower with
every applicant. Each endpoint below must use a fixed number of queries, however many applications the job has."""
import pytest
from sqlalchemy import event

from app.extensions import db
from app.models import (Application, ApplicationEvent, Candidate, EvaluationReport, JobPosting, SkillProfile, User,
                        utcnow)
from tests.conftest import build_app, teardown, token

RECRUITER = "h.aali@lires.bh"


@pytest.fixture(scope="module")
def c(tmp_path_factory):
    client = build_app(tmp_path_factory.mktemp("qc"))
    yield client
    teardown(client)


def _company_job(c) -> int:
    with c.app.app_context():
        rec = User.query.filter_by(email=RECRUITER).one()
        return JobPosting.query.filter_by(company_id=rec.company_id).order_by(JobPosting.job_id).first().job_id


def _add_applications(c, job_id: int, n: int) -> None:
    """n more scored applications on the job, each with skills, a report and stage events."""
    with c.app.app_context():
        job = db.session.get(JobPosting, job_id)
        rec = User.query.filter_by(email=RECRUITER).one()
        for i in range(n):
            cand = Candidate(name=f"Load Test {job_id}-{i}", email=f"load{job_id}.{i}@example.bh",
                             company_id=job.company_id, years_experience=3 + i % 7, expected_salary=900 + 10 * i,
                             resume_filename="cv.pdf", parsed_data_json={"highest_education_level": "bachelor"})
            cand.skills = [SkillProfile(skill_name="Python", proficiency_level=70),
                           SkillProfile(skill_name="SQL", proficiency_level=60)]
            score = 40 + (i * 7) % 60
            app = Application(candidate=cand, job=job, suitability_score=score, cost_to_ability_ratio=round(9 / score, 3),
                              salary_used=900 + 10 * i, rank=100 + i, status="evaluated", source="recruiter",
                              uploaded_by=rec.user_id, evaluated_at=utcnow(),
                              evaluation_json={"tier": "B", "criteria": [{"name": "Python", "weight": 50, "score": score}]})
            app.events = [ApplicationEvent(status="received", label="Received"),
                          ApplicationEvent(status="evaluated", label="Evaluated")]
            db.session.add(app)
            db.session.flush()
            db.session.add(EvaluationReport(application_id=app.application_id,
                                            report_json={"summary": "ok", "suitability": score}))
        db.session.commit()


def _count(c, path: str, headers) -> tuple[int, dict]:
    n = {"q": 0}

    def inc(*_a, **_k):
        n["q"] += 1
    with c.app.app_context():
        engine = db.engine
    event.listen(engine, "before_cursor_execute", inc)
    try:
        r = c.get(path, headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", inc)
    assert r.status_code == 200, (path, r.status_code, r.get_data(as_text=True)[:300])
    return n["q"], r.get_json()


def _assert_flat(c, path_for, budget: int, check=None):
    """Measure, add 15 applications, measure again: the count must not grow and must stay within budget."""
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    path = path_for(c, job_id)
    c.get(path, headers=h)  # warm-up: the first view stores market reference rows once
    before, _ = _count(c, path, h)
    _add_applications(c, job_id, 15)
    after, body = _count(c, path, h)
    assert after == before, f"{path}: {before} queries before, {after} after adding 15 applications"
    assert after <= budget, f"{path}: {after} queries (budget {budget})"
    if check:
        check(c, job_id, body)


def _ids_scores(c, job_id):
    with c.app.app_context():
        return {a.application_id: a.suitability_score for a in Application.query.filter_by(job_id=job_id)}


def test_leaderboard_query_budget(c):
    def check(c, job_id, body):
        expected = _ids_scores(c, job_id)
        got = {x["application_id"]: x["suitability_score"] for x in body["items"]}
        assert body["total"] == len(expected)
        assert all(expected[k] == v for k, v in got.items())
    _assert_flat(c, lambda c, j: f"/api/applications?job_id={j}&per_page=200", 8, check)


def test_recent_query_budget(c):
    _assert_flat(c, lambda c, j: "/api/applications/recent", 8)


def test_compare_query_budget(c):
    def path(c, job_id):
        with c.app.app_context():
            ids = [a.application_id for a in Application.query.filter(
                Application.job_id == job_id, Application.suitability_score.isnot(None))
                .order_by(Application.application_id).limit(4)]
        return "/api/compare?ids=" + ",".join(map(str, ids))
    _assert_flat(c, path, 11)  # +1: company-wide skills for the company comparison (once per company, not per candidate)


def test_reports_query_budget(c):
    _assert_flat(c, lambda c, j: "/api/reports?per_page=200", 8)


def test_analytics_query_budget(c):
    _assert_flat(c, lambda c, j: "/api/analytics", 15)


def test_application_detail_query_budget(c):
    """The full comparison on one application must not grow with the company's size (review finding 3)."""
    def path(c, job_id):
        with c.app.app_context():
            aid = Application.query.filter(Application.job_id == job_id, Application.suitability_score.isnot(None)) \
                .order_by(Application.application_id).first().application_id
        return f"/api/applications/{aid}"
    _assert_flat(c, path, 40)


def test_company_comparison_loads_criteria_not_whole_evaluations(c):
    """The company-wide query reads only the criteria out of each evaluation, not summaries and questions too."""
    h = token(c, RECRUITER)
    job_id = _company_job(c)
    with c.app.app_context():
        aid = Application.query.filter(Application.job_id == job_id, Application.suitability_score.isnot(None)) \
            .order_by(Application.application_id).first().application_id
        engine = db.engine
    seen: list[str] = []
    grab = lambda conn, cursor, stmt, params, ctx, many: seen.append(stmt)  # noqa: E731
    event.listen(engine, "before_cursor_execute", grab)
    try:
        assert c.get(f"/api/applications/{aid}", headers=h).status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", grab)
    company_wide = [s for s in seen if "applications.job_id IN" in s and "suitability_score IS NOT NULL" in s]
    assert company_wide, "expected one company-wide query"
    assert not any("applications.evaluation_json AS" in s for s in company_wide), company_wide[0][:400]
