"""MarketBenchmarkService + multi-level comparison (FR-06, FR-07, FR-08, Report §2.3.3).

Three frames of reference:
  • Local          – the candidate vs. the same job batch
  • Organisational – the candidate vs. every evaluated application in the organisation's history
  • Market         – salary & skill statistics from a third-party job-market API (RapidAPI JSearch),
                     falling back to a bundled GCC reference dataset. Results are cached with
                     `fetched_at` and calls are rate-limited (Domain requirement, §3.3.3).
"""
from __future__ import annotations

import statistics
import threading
import time
from datetime import timedelta

import requests

from ..extensions import db
from ..models import Application, JobPosting, MarketBenchmark, SkillProfile, utcnow
from .pool import MIN_POOL, criteria_rows as _criteria, job_pool, pool_scores, pool_stats

REFERENCE_SOURCE = "LIRES GCC Reference Dataset 2026"

# Monthly salaries in BHD (P25 / P50 / P75) by role family — Bahrain / GCC tech & business market.
ROLE_SALARIES = [
    (("principal", "staff", "head of", "director"), (2000, 2500, 3100)),
    (("architect",), (1700, 2100, 2600)),
    (("senior full stack", "senior software", "senior backend", "senior frontend", "senior platform"),
     (1250, 1500, 1800)),
    (("full stack", "software engineer", "backend", "frontend", "developer", "platform"), (850, 1100, 1350)),
    (("data scientist", "machine learning", "ml engineer", "ai engineer"), (1300, 1650, 2000)),
    (("data analyst", "business analyst", "bi "), (750, 950, 1200)),
    (("devops", "cloud", "sre", "site reliability"), (1150, 1450, 1750)),
    (("ui/ux", "product designer", "designer"), (700, 900, 1150)),
    (("hr ", "talent", "recruit", "people"), (650, 850, 1100)),
    (("accountant", "finance", "financial"), (700, 950, 1250)),
    (("manager", "lead"), (1400, 1750, 2200)),
    (("intern", "graduate", "junior", "trainee"), (400, 550, 700)),
]
DEFAULT_SALARY = (800, 1000, 1300)

# Market-level proficiency (0–100) and prevalence (share of market profiles) per skill.
SKILL_MARKET = {
    "React": (74, 0.62), "TypeScript": (70, 0.55), "JavaScript": (76, 0.78), "HTML/CSS": (78, 0.80),
    "Python": (76, 0.66), "Flask": (64, 0.28), "Django": (68, 0.34), "FastAPI": (60, 0.22),
    "REST API Design": (75, 0.70), "GraphQL": (58, 0.18), "PostgreSQL": (71, 0.52), "Supabase": (55, 0.12),
    "SQL": (74, 0.72), "Redis": (60, 0.30), "MongoDB": (62, 0.35), "SQLAlchemy/ORM": (64, 0.40),
    "LLM Integration": (52, 0.21), "Machine Learning": (58, 0.27), "NLP": (55, 0.18),
    "Docker": (78, 0.58), "Kubernetes": (66, 0.31), "AWS": (72, 0.49), "Azure": (66, 0.33),
    "CI/CD": (74, 0.51), "Linux": (73, 0.60), "Git": (82, 0.88), "Testing/TDD": (65, 0.45),
    "System Architecture": (75, 0.41), "Security": (63, 0.33), "Leadership": (68, 0.42),
    "Communication": (72, 0.75), "Agile/Scrum": (73, 0.64), "Project Management": (66, 0.38),
    "Pandas/NumPy": (66, 0.36), "Data Analysis": (70, 0.48), "Recruitment": (70, 0.20),
    "UI/UX Design": (68, 0.22), "Java": (70, 0.40), "C#/.NET": (69, 0.38), "Go": (60, 0.12),
}
MARKET_MEDIAN_SUITABILITY = 72.0

_api_lock = threading.Lock()
_last_call = [0.0]
MIN_INTERVAL_S = 1.2  # rate limit for third-party calls


def _role_salary(title: str) -> tuple[float, float, float]:
    t = f" {title.lower()} "
    for keys, sal in ROLE_SALARIES:
        if any(k in t for k in keys):
            return sal
    return DEFAULT_SALARY


class MarketBenchmarkService:
    def __init__(self, cfg):
        self.cfg = cfg
        self.ttl = timedelta(days=cfg["BENCHMARK_CACHE_DAYS"])

    # ---- class-diagram method: fetchFromAPI() ----
    def fetch_from_api(self, job_title: str) -> dict | None:
        key = self.cfg.get("RAPIDAPI_KEY")
        if not key:
            return None
        with _api_lock:
            wait = MIN_INTERVAL_S - (time.time() - _last_call[0])
            if wait > 0:
                time.sleep(wait)
            _last_call[0] = time.time()
        try:
            r = requests.get(
                f"https://{self.cfg['RAPIDAPI_HOST']}/estimated-salary",
                params={"job_title": job_title, "location": "Bahrain", "location_type": "COUNTRY",
                        "years_of_experience": "ALL"},
                headers={"X-RapidAPI-Key": key, "X-RapidAPI-Host": self.cfg["RAPIDAPI_HOST"]}, timeout=12,
            )
            r.raise_for_status()
            rows = r.json().get("data") or []
            if not rows:
                return None
            d = rows[0]
            factor = self._to_bhd_monthly(d.get("salary_currency", "USD"), d.get("salary_period", "YEAR"))
            med = d.get("median_salary") or ((d.get("min_salary", 0) + d.get("max_salary", 0)) / 2)
            return {"p25": round(d.get("min_salary", med * 0.8) * factor), "p50": round(med * factor),
                    "p75": round(d.get("max_salary", med * 1.2) * factor),
                    "source": f"RapidAPI JSearch ({d.get('publisher_name', 'aggregated')})"}
        except Exception:  # noqa: BLE001 — any API failure falls back to the reference dataset
            return None

    def _to_bhd_monthly(self, currency: str, period: str) -> float:
        rate = {"BHD": 1.0, "USD": self.cfg["USD_TO_BHD"], "SAR": 0.1003, "AED": 0.1024, "EUR": 0.41,
                "GBP": 0.48}.get((currency or "USD").upper(), self.cfg["USD_TO_BHD"])
        per = {"YEAR": 1 / 12, "MONTH": 1.0, "WEEK": 4.33, "HOUR": 173.0}.get((period or "YEAR").upper(), 1 / 12)
        return rate * per

    def role_benchmark(self, job_title: str) -> MarketBenchmark:
        row = (MarketBenchmark.query.filter_by(job_title=job_title, skill_name=None)
               .order_by(MarketBenchmark.fetched_at.desc()).first())
        if row and utcnow() - row.fetched_at < self.ttl:
            return row
        api = self.fetch_from_api(job_title)
        p25, p50, p75 = (api["p25"], api["p50"], api["p75"]) if api else _role_salary(job_title)
        if row is None:
            row = MarketBenchmark(job_title=job_title, skill_name=None)
            db.session.add(row)
        row.avg_salary, row.p25_salary, row.p75_salary = p50, p25, p75
        row.market_avg_score = MARKET_MEDIAN_SUITABILITY
        row.source_api = api["source"] if api else REFERENCE_SOURCE
        row.fetched_at = utcnow()
        db.session.commit()
        return row

    def skill_benchmarks(self, job_title: str, skills: list[str]) -> dict[str, MarketBenchmark]:
        out = {}
        existing = {b.skill_name: b for b in MarketBenchmark.query.filter(
            MarketBenchmark.job_title == job_title, MarketBenchmark.skill_name.in_(skills)).all()}
        changed = False
        for s in skills:
            row = existing.get(s)
            if row is None or utcnow() - row.fetched_at >= self.ttl:
                score, prev = SKILL_MARKET.get(s, (62, 0.25))
                if row is None:
                    row = MarketBenchmark(job_title=job_title, skill_name=s)
                    db.session.add(row)
                row.market_avg_score, row.prevalence = score, prev
                row.source_api, row.fetched_at = REFERENCE_SOURCE, utcnow()
                changed = True
            out[s] = row
        if changed:  # a commit expires every loaded object, which a read-only request would then reload row by row
            db.session.commit()
        return out

    # ---- class-diagram method: refreshData() ----
    def refresh_data(self, job_titles: list[str]) -> int:
        MarketBenchmark.query.filter(MarketBenchmark.job_title.in_(job_titles)).delete(synchronize_session=False)
        db.session.commit()
        for t in job_titles:
            self.role_benchmark(t)
        return len(job_titles)

    def market_salary(self, job_title: str) -> float:
        return float(self.role_benchmark(job_title).avg_salary)


def _percentile(value: float, population: list[float]) -> float:
    if not population:
        return 100.0
    below = sum(1 for p in population if p < value)
    equal = sum(1 for p in population if p == value)
    return round(100.0 * (below + 0.5 * equal) / len(population), 1)


def warm_benchmark_cache(apps: list[Application], svc: MarketBenchmarkService) -> dict:
    """Market lookups shared by several applications (the comparison view): one role and one skill query per job
    title instead of one per candidate. Pass the result to multi_level()."""
    cache: dict = {}
    skills_by_title: dict[str, set[str]] = {}
    for a in apps:
        skills_by_title.setdefault(a.job.title, set()).update(s.skill_name for s in a.candidate.skills)
    for title, skills in skills_by_title.items():
        cache[("role", title)] = svc.role_benchmark(title)
        cache[("skills", title)] = svc.skill_benchmarks(title, sorted(skills)) if skills else {}
    return cache


ADVANCED = ("shortlisted", "interview", "hired")


def _group(values: list[float]) -> dict:
    return {"count": len(values), "avg": round(statistics.mean(values), 1) if len(values) >= MIN_POOL else None}


def _company_detail(cache: dict, company_id: int, org_rows) -> dict:
    """Company-wide criterion scores and skill proficiencies, looked up once per company per request."""
    key = ("org_detail", company_id)
    if key in cache:
        return cache[key]
    live = [r for r in org_rows if r.status != "withdrawn"]
    criteria: dict[str, list[float]] = {}
    for r in live:
        for c in _criteria(r.criteria):
            criteria.setdefault(c["name"], []).append(c["score"])
    people = {r.candidate_id for r in live}
    skills: dict[str, dict[int, float]] = {}
    if people:
        applicants = (db.session.query(Application.candidate_id).join(JobPosting)
                      .filter(JobPosting.company_id == company_id, Application.suitability_score.isnot(None),
                              Application.status != "withdrawn"))
        for cid, name, level in db.session.query(SkillProfile.candidate_id, SkillProfile.skill_name,
                                                 SkillProfile.proficiency_level).filter(
                SkillProfile.candidate_id.in_(applicants)):
            held = skills.setdefault(name, {})
            held[cid] = max(held.get(cid, 0), level or 0)
    cache[key] = {"criteria": criteria, "skills": skills, "population": len(people)}
    return cache[key]


def _company_comparison(app: Application, company: dict, org_rows, skill_rows: list[dict]) -> dict:
    live = [r for r in org_rows if r.status != "withdrawn"]
    st = pool_stats([r.suitability_score for r in live])
    # leave the person out, not just this application: their other applications here aren't a benchmark for them
    others = [r for r in live if r.application_id != app.application_id and r.candidate_id != app.candidate_id]
    crit = []
    for c in _criteria((app.evaluation_json or {}).get("criteria")):
        vals = company["criteria"].get(c["name"], [])
        enough = len(vals) >= MIN_POOL
        crit.append({"name": c["name"], "score": c["score"], "count": len(vals),
                     "company_avg": round(statistics.mean(vals), 1) if enough else None,
                     "company_median": round(statistics.median(vals), 1) if enough else None})
    skills = []
    for row in skill_rows:
        held = company["skills"].get(row["skill"], {})
        skills.append({"skill": row["skill"], "candidate": row["candidate"], "holders": len(held),
                       "population": company["population"],
                       "company_avg": round(statistics.mean(held.values()), 1) if len(held) >= MIN_POOL else None})
    return {
        "org_median": st["median"] if st else None, "p25": st["p25"] if st else None, "p75": st["p75"] if st else None,
        "advanced": _group([r.suitability_score for r in others if r.status in ADVANCED]),
        "hired": _group([r.suitability_score for r in others if r.status == "hired"]),
        "criteria": crit, "skills": skills,
    }


def multi_level(app: Application, svc: MarketBenchmarkService, cache: dict | None = None) -> dict:
    """Local / organisational / market benchmark block for one application. `cache` (optional) shares the
    company-wide and market lookups between several calls in one request."""
    cache = {} if cache is None else cache
    job = app.job
    score = app.suitability_score or 0
    batch = [a.suitability_score for a in job.applications if a.suitability_score is not None]
    # FR-07 organisational level = this company's own history only (v2 tenant isolation)
    org_key = ("org", job.company_id)
    if org_key not in cache:
        company_jobs = db.session.query(JobPosting.job_id).filter(JobPosting.company_id == job.company_id)
        cache[org_key] = db.session.query(
            Application.application_id, Application.job_id, Application.suitability_score, Application.status,
            Application.evaluation_json["criteria"].label("criteria"), Application.candidate_id).filter(
            Application.suitability_score.isnot(None), Application.job_id.in_(company_jobs)).all()
    org_rows = cache[org_key]
    org = [r.suitability_score for r in org_rows]
    org_hist = [r.suitability_score for r in org_rows if r.job_id != job.job_id]
    company = _company_detail(cache, job.company_id, org_rows)
    batch_car = [a.cost_to_ability_ratio for a in job.applications if a.cost_to_ability_ratio]
    role = cache.get(("role", job.title)) or svc.role_benchmark(job.title)
    market_car = round(role.avg_salary / MARKET_MEDIAN_SUITABILITY, 2) if role.avg_salary else None

    # criterion-level comparison vs batch average
    crit_batch: dict[str, list[float]] = {}
    for a in job.applications:
        for c in _criteria((a.evaluation_json or {}).get("criteria")):
            crit_batch.setdefault(c["name"], []).append(c["score"])
    pool = job_pool(job)
    crit_rows = []
    for c in _criteria((app.evaluation_json or {}).get("criteria")):
        vals = crit_batch.get(c["name"], [])
        pvals = pool["criteria"].get(c["name"], [])
        pst = pool_stats(pvals)
        crit_rows.append({"name": c["name"], "score": c["score"], "weight": c.get("weight", 0),
                          "batch_avg": round(statistics.mean(vals), 1) if vals else None,
                          "batch_median": pst["median"] if pst else (round(statistics.median(pvals), 1) if pvals else None),
                          "p25": pst["p25"] if pst else None, "p75": pst["p75"] if pst else None})
    job_scores = pool_scores(job.applications)
    job_stats = pool_stats(job_scores)
    threshold = job.threshold or 75

    skills = [s.skill_name for s in app.candidate.skills]
    sb = cache.get(("skills", job.title))
    if sb is None:
        sb = svc.skill_benchmarks(job.title, skills) if skills else {}
    skill_rows = []
    for s in sorted(app.candidate.skills, key=lambda s: -(s.proficiency_level or 0))[:12]:
        m = sb.get(s.skill_name)
        skill_rows.append({"skill": s.skill_name, "candidate": s.proficiency_level,
                           "market": m.market_avg_score if m else None,
                           "delta": round((s.proficiency_level or 0) - (m.market_avg_score or 0), 1) if m else None,
                           "prevalence": m.prevalence if m else None})

    org_extra = _company_comparison(app, company, org_rows, skill_rows)
    other_apps = [a for a in app.candidate.applications
                  if a.application_id != app.application_id and a.job and a.job.company_id == job.company_id]
    return {
        "local": {
            "rank": app.rank, "batch_size": len(batch), "percentile": _percentile(score, batch),
            "batch_avg": round(statistics.mean(batch), 1) if batch else None,
            "batch_median": round(statistics.median(batch), 1) if batch else None,
            "batch_top": round(max(batch), 1) if batch else None,
            "batch_avg_car": round(statistics.mean(batch_car), 2) if batch_car else None,
            "batch_median_car": round(statistics.median(batch_car), 2) if batch_car else None,
            "car": app.cost_to_ability_ratio,
            "p25": job_stats["p25"] if job_stats else None, "p75": job_stats["p75"] if job_stats else None,
            "scores": sorted(job_scores),  # staff only; kept in report snapshots so their histogram stays as it was
            "threshold": threshold,
            "gap_to_top": round(max(batch) - score, 1) if batch else None,
            "gap_to_threshold": round(score - threshold, 1),
            "criteria": crit_rows,
        },
        "organizational": {
            "population": len(org), "percentile": _percentile(score, org),
            "org_avg": round(statistics.mean(org), 1) if org else None,
            "historical_avg": round(statistics.mean(org_hist), 1) if org_hist else None,
            "historical_count": len(org_hist),
            **org_extra,
            "other_applications": [{"job_title": a.job.title, "job_code": a.job.code,
                                    "score": a.suitability_score, "rank": a.rank, "status": a.status}
                                   for a in other_apps],
        },
        "market": {
            "source": role.source_api, "fetched_at": role.fetched_at.isoformat() + "Z",
            "salary_p25": role.p25_salary, "salary_p50": role.avg_salary, "salary_p75": role.p75_salary,
            "median_suitability": role.market_avg_score,
            "salary_delta_pct": round(100 * ((app.salary_used or 0) - role.avg_salary) / role.avg_salary, 1)
            if app.salary_used and role.avg_salary else None,
            "market_car": market_car,
            "car": app.cost_to_ability_ratio, "salary_used": app.salary_used, "salary_source": app.salary_source,
            "score_delta": round(score - (role.market_avg_score or 0), 1),
            "skills": skill_rows,
        },
    }
