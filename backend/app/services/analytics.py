"""Recruitment analytics & business intelligence (FR-10, Report §2.3.5, §5.2.7)."""
from __future__ import annotations

import statistics

from ..models import Application, JobPosting
from .benchmark import SKILL_MARKET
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


def dashboard(job: JobPosting | None, company_id: int) -> dict:
    """Company dashboard. Every query is restricted to `company_id` (v2 tenant isolation)."""
    company_jobs = JobPosting.query.filter(JobPosting.company_id == company_id)
    q = Application.query.filter(Application.job_id.in_([j.job_id for j in company_jobs]))
    if job is not None:
        q = q.filter(Application.job_id == job.job_id)
    apps = q.all()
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
        ("Applied Submissions", "Raw PDF & DOCX received", len(apps)),
        ("LLM Semantically Parsed", "Structured profile extracted", parsed),
        ("Suitability Scored", "Weighted rubric evaluation", len(scored)),
        (f"Recommended (≥ {threshold:g})", "Meets job threshold", kpis["recommended"]),
        ("Interview Stage", "Shortlisted / interview / hired", kpis["in_interview"]),
    ]
    funnel = [{"stage": s, "hint": h, "count": c, "pct": round(100 * c / n, 1)} for s, h, c in funnel_counts]

    # skills heatmap vs market
    jobs = [job] if job else company_jobs.all()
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

    by_job = []
    for j in company_jobs.order_by(JobPosting.created_at.desc()).all():
        s = [a.suitability_score for a in j.applications if a.suitability_score is not None]
        by_job.append({"job_id": j.job_id, "code": j.code, "title": j.title, "applicants": len(j.applications),
                       "avg_score": round(statistics.mean(s), 1) if s else None,
                       "top_score": round(max(s), 1) if s else None,
                       "recommended": sum(1 for x in s if x >= (j.threshold or 75))})

    return {"job": job.to_dict() if job else None, "kpis": kpis, "distribution": distribution,
            "funnel": funnel, "skills_heatmap": heat, "advisory": advisory, "scatter": scatter,
            "top_candidates": [a.to_dict(with_eval=False) for a in top], "by_job": by_job}
