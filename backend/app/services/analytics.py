"""Recruitment analytics & business intelligence (FR-10, Report §2.3.5, §5.2.7)."""
from __future__ import annotations

import statistics

from sqlalchemy.orm import joinedload, selectinload

from ..models import Application, JobPosting
from .benchmark import SKILL_MARKET
from .loading import application_row_options
from .skills_catalog import canonicalize

BUCKETS = [(0, 40, "0-40"), (40, 60, "41-60"), (60, 75, "61-75"), (75, 90, "76-90"), (90, 100, "91-100")]


def _assessment(delta: float, prevalence: float) -> dict:
    if delta >= 8:
        return {"label": "Healthy Surplus", "level": "surplus"}
    if delta >= 3:
        return {"label": "Balanced Supply", "level": "surplus"}
    if delta >= -5:
        return {"label": "Market Parity", "level": "par"}
    if delta >= -15 and prevalence >= 0.3:
        return {"label": "Moderate Gap", "level": "gap"}
    return {"label": "Severe Talent Gap", "level": "critical"}


def _weekly(apps, weeks: int = 8) -> list[dict]:
    from datetime import timedelta
    from ..models import utcnow
    today = utcnow().date()
    start = today - timedelta(days=today.weekday()) - timedelta(weeks=weeks - 1)  # Monday, `weeks` weeks ago
    rows = []
    for i in range(weeks):
        lo = start + timedelta(weeks=i)
        hi = lo + timedelta(weeks=1)
        y, w, _ = lo.isocalendar()
        rows.append({"week": f"{y}-W{w:02d}", "start": lo.isoformat(),
                     "count": sum(1 for a in apps if lo <= a.submitted_at.date() < hi)})
    return rows


def _upcoming(company_id: int, n: int = 5) -> list[dict]:
    from ..models import ACTIVE_INTERVIEW, Interview, iso, utcnow
    q = (Interview.query.join(Application).join(JobPosting)
         .filter(JobPosting.company_id == company_id, Interview.status.in_(ACTIVE_INTERVIEW),
                 Interview.scheduled_at >= utcnow()).order_by(Interview.scheduled_at.asc())
         .options(joinedload(Interview.application).joinedload(Application.candidate),
                  joinedload(Interview.application).joinedload(Application.job)).limit(n))
    return [{"interview_id": i.interview_id, "scheduled_at": iso(i.scheduled_at), "status": i.status,
             "candidate_name": i.application.candidate.name, "job_title": i.application.job.title,
             "application_id": i.application_id, "candidate_id": i.application.candidate_id} for i in q]


STAGE_NAMES = {"evaluated": "Waiting for review", "shortlisted": "Shortlisted", "interview": "Interview", "hold": "On hold",
               "hired": "Hired", "rejected": "Not selected", "withdrawn": "Withdrawn", "failed": "Couldn't be read"}


def _flow(apps) -> list[dict]:
    """The pipeline as flows for a Sankey diagram: applied → scored (or not) → against the job's pass mark → stage now."""
    from collections import Counter
    links: Counter = Counter()
    for a in apps:
        if a.suitability_score is None:
            nxt = ("Couldn't be read" if a.status == "failed" else "Still being screened"
                   if a.status in ("received", "processing") else "Withdrawn before scoring")
            links[("Applied", nxt)] += 1
            continue
        links[("Applied", "Scored")] += 1
        band = "At or above the pass mark" if a.suitability_score >= (a.job.threshold or 75) else "Below the pass mark"
        links[("Scored", band)] += 1
        links[(band, STAGE_NAMES.get(a.status, a.status.replace("_", " ").title()))] += 1
    return [{"source": s, "target": t, "value": v} for (s, t), v in links.items() if v]


def _overview(all_jobs, company_id: int, weekly: list[dict]) -> dict:
    """The recruiter Overview: three figures and the oldest applications still waiting for a review."""
    from datetime import timedelta
    from ..models import ACTIVE_INTERVIEW, Interview, iso, utcnow
    from .pool import pool_scores, pool_stats, range_counts
    now = utcnow()
    soon = (Interview.query.join(Application).join(JobPosting)
            .filter(JobPosting.company_id == company_id, Interview.status.in_(ACTIVE_INTERVIEW),
                    Interview.scheduled_at >= now, Interview.scheduled_at < now + timedelta(days=7)).count())
    above, waiting = 0, []
    for j in all_jobs:
        scores = pool_scores(j.applications)
        stats = pool_stats(scores)
        above += range_counts(scores, stats)[1]
        band = [stats["p25"], stats["p75"]] if stats else None
        for a in j.applications:
            if a.status == "evaluated":
                waiting.append((a, j, band, stats["median"] if stats else None))
    waiting.sort(key=lambda t: t[0].submitted_at)
    return {
        "new_this_week": weekly[-1]["count"] if weekly else 0,
        "interviews_next_7d": soon,
        "above_range": above,
        "needs_attention": [{"application_id": a.application_id, "candidate_id": a.candidate_id,
                             "candidate_name": a.candidate.name if a.candidate else "—", "job_id": j.job_id,
                             "job_title": j.title, "score": a.suitability_score, "band": band, "median": median,
                             "submitted_at": iso(a.submitted_at)} for a, j, band, median in waiting[:8]],
    }


def candidate_dashboard(cand, bench) -> dict:
    """The candidate's own analytics (design §5.8): no rank, CAR or anything about other candidates."""
    from collections import Counter
    from ..models import ACTIVE_INTERVIEW, utcnow
    from .candidate_view import _stage, completeness, interview_view
    from .events import STAGE_LABELS
    apps = cand.applications
    by_stage = Counter(STAGE_LABELS.get(_stage(a), _stage(a)) for a in apps)
    scored = [a for a in apps if a.suitability_score is not None]
    gaps = Counter(g.get("skill") for a in scored for g in (a.evaluation_json or {}).get("gaps", []) if g.get("skill"))
    skills = {s.skill_name: s.proficiency_level for s in cand.skills}
    market: dict[str, dict] = {}
    for title in {a.job.title for a in apps}:
        for name, m in bench.skill_benchmarks(title, list(skills)).items():
            row = market.setdefault(name, {"skill": name, "you": skills.get(name), "market": m.market_avg_score,
                                           "prevalence": m.prevalence})
            row["market"] = max(row["market"] or 0, m.market_avg_score or 0)
    upcoming = sorted((i for a in apps for i in a.interviews
                       if i.status in ACTIVE_INTERVIEW and i.scheduled_at >= utcnow()), key=lambda i: i.scheduled_at)
    return {
        "completeness": completeness(cand),
        "by_stage": dict(by_stage),
        "scores": [{"application_id": a.application_id, "job_title": a.job.title, "company_name": a.job.company.name,
                    "score": a.suitability_score, "tier": (a.evaluation_json or {}).get("tier")} for a in scored],
        "avg_score": round(statistics.mean(a.suitability_score for a in scored), 1) if scored else None,
        "top_gaps": [{"skill": k, "count": v} for k, v in gaps.most_common(5)],
        "skills_vs_market": sorted(market.values(), key=lambda r: -(r["you"] or 0))[:8],
        "upcoming_interviews": [{**interview_view(i), "job_title": i.application.job.title,
                                 "company_name": i.application.job.company.name,
                                 "application_id": i.application_id} for i in upcoming[:5]],
    }


def dashboard(job: JobPosting | None, company_id: int) -> dict:
    """Company dashboard. Every query is restricted to `company_id` (v2 tenant isolation)."""
    # every company job with its applications, in one round of queries (each lazy load is a Supabase round trip)
    all_jobs = (JobPosting.query.filter(JobPosting.company_id == company_id)
                .options(selectinload(JobPosting.applications)).order_by(JobPosting.created_at.desc()).all())
    q = Application.query.filter(Application.job_id.in_([j.job_id for j in all_jobs]))
    if job is not None:
        q = q.filter(Application.job_id == job.job_id)
    apps = q.options(*application_row_options()).all()
    scored = [a for a in apps if a.suitability_score is not None]
    scores = [a.suitability_score for a in scored]
    threshold = job.threshold if job else 75.0
    cars = [a.cost_to_ability_ratio for a in scored if a.cost_to_ability_ratio]
    latency = [a.processing_ms for a in scored if a.processing_ms]
    failed = sum(1 for a in apps if a.status == "failed")
    parsed = sum(1 for a in apps if a.candidate and a.candidate.resume_text)

    kpis = {
        "resumes_total": len(apps), "resumes_processed": len(scored),
        "parsed_pct": round(100 * parsed / len(apps), 1) if apps else 0,
        "mean_suitability": round(statistics.mean(scores), 1) if scores else None,
        "median_suitability": round(statistics.median(scores), 1) if scores else None,
        "std_suitability": round(statistics.pstdev(scores), 1) if len(scores) > 1 else 0,
        "avg_car": round(statistics.mean(cars), 2) if cars else None,
        "best_car": round(min(cars), 2) if cars else None,
        "high_match": sum(1 for s in scores if s >= 85),
        "recommended": sum(1 for s in scores if s >= threshold),
        "avg_latency_s": round(statistics.mean(latency) / 1000, 2) if latency else None,
        "failed": failed, "threshold": threshold,
        "in_interview": sum(1 for a in apps if a.status in ("interview", "shortlisted", "hired")),
    }

    # non-overlapping buckets: [0,40], (40,60], (60,75], (75,90], (90,100]
    distribution = [{"range": label, "count": sum(1 for s in scores if (lo < s <= hi) or (lo == 0 and s <= hi))}
                    for lo, hi, label in BUCKETS]

    n = len(apps) or 1
    funnel_counts = [
        ("Applications", "CVs received", len(apps)),
        ("CV Read", "Profile extracted from the CV", parsed),
        ("Scored", "Scored against the job criteria", len(scored)),
        (f"Recommended (≥ {threshold:g})", "Meets job threshold", kpis["recommended"]),
        ("Interview Stage", "Shortlisted, interviewing or hired", kpis["in_interview"]),
    ]
    funnel = [{"stage": s, "hint": h, "count": c, "pct": round(100 * c / n, 1)} for s, h, c in funnel_counts]

    # skills heatmap vs market
    jobs = [job] if job else all_jobs
    weight_by_skill: dict[str, float] = {}
    for j in jobs:
        for c in j.criteria_json or []:
            kws = c.get("keywords") or []
            for kw in kws:
                sk = canonicalize(kw)
                weight_by_skill[sk] = max(weight_by_skill.get(sk, 0), float(c.get("weight") or 0) / max(1, len(kws)))
    cand_ids = {a.candidate_id for a in apps}
    profiles: dict[str, list[float]] = {}
    for a in apps:
        for s in a.candidate.skills if a.candidate else []:
            profiles.setdefault(s.skill_name, []).append(s.proficiency_level or 0)
    heat = []
    for sk, w in sorted(weight_by_skill.items(), key=lambda kv: -kv[1])[:10]:
        vals = profiles.get(sk, [])
        prevalence = len(vals) / (len(cand_ids) or 1)
        # batch proficiency counts non-holders as 0-weighted: avg among holders scaled by prevalence
        batch_avg = round(statistics.mean(vals) * (0.55 + 0.45 * prevalence), 1) if vals else 0.0
        m_score, m_prev = SKILL_MARKET.get(sk, (62, 0.25))
        delta = round(batch_avg - m_score, 1)
        heat.append({"skill": sk, "weight": round(w, 1), "batch_avg": batch_avg, "market_avg": m_score,
                     "delta": delta, "prevalence": round(prevalence * 100, 1),
                     "market_prevalence": round(m_prev * 100, 1), "assessment": _assessment(delta, prevalence)})

    advisory = None
    worst = sorted(heat, key=lambda h: h["delta"])[:1]
    if worst and worst[0]["delta"] < -5:
        w = worst[0]
        best = max(heat, key=lambda h: h["delta"])
        advisory = {
            "skill": w["skill"],
            "text": (f"{w['skill']} gap detected: only {w['prevalence']:.0f}% of applicants evidence it "
                     f"(batch proficiency {w['batch_avg']} vs market {w['market_avg']}). Strongest supply is in "
                     f"{best['skill']} ({best['batch_avg']}). Consider targeted technical-round questions on "
                     f"{w['skill']} or adjusting sourcing channels."),
        }

    scatter = [{"application_id": a.application_id, "candidate_id": a.candidate_id, "name": a.candidate.name, "score": a.suitability_score,
                "salary": a.salary_used, "car": a.cost_to_ability_ratio, "salary_source": a.salary_source}
               for a in scored if a.salary_used]
    top = sorted(scored, key=lambda a: (-(a.suitability_score or 0), a.cost_to_ability_ratio or 1e9))[:5]

    from .pool import pool_scores, pool_stats
    by_job = []
    for j in all_jobs:
        s = [a.suitability_score for a in j.applications if a.suitability_score is not None]
        by_job.append({"job_id": j.job_id, "code": j.code, "title": j.title, "applicants": len(j.applications),
                       "avg_score": round(statistics.mean(s), 1) if s else None,
                       "top_score": round(max(s), 1) if s else None,
                       "recommended": sum(1 for x in s if x >= (j.threshold or 75)),
                       "pool": pool_stats(pool_scores(j.applications))})

    kpis["platform_applicants"] = sum(1 for a in apps if a.source == "platform")
    weekly = _weekly(apps)
    return {"job": job.to_dict() if job else None, "kpis": kpis,
            "overview": _overview(all_jobs, company_id, weekly) if job is None else None,
            "flow": _flow(apps),
            "applicants_per_week": weekly, "upcoming_interviews": _upcoming(company_id), "distribution": distribution,
            "funnel": funnel, "skills_heatmap": heat, "advisory": advisory, "scatter": scatter,
            "top_candidates": [a.to_dict(with_eval=False) for a in top], "by_job": by_job}
