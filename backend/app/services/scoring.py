"""Quantified suitability scoring and ranking (FR-04, FR-05, Report §5.2.4).

The LLM proposes per-criterion scores; the backend applies the rubric weights so the final
0–100 score is reproducible and consistent across every candidate of a job batch.
"""
import threading
from collections import defaultdict

from ..extensions import db
from ..models import Application


def weighted_score(criteria_results: list[dict], rubric: list[dict]) -> tuple[float, list[dict]]:
    weights = {c["name"]: float(c.get("weight") or 0) for c in rubric}
    total_w = sum(weights.values()) or 1.0
    breakdown, acc = [], 0.0
    for r in criteria_results:
        w = weights.get(r["name"], 0.0)
        pts = r["score"] * w / total_w
        acc += pts
        breakdown.append({**r, "weight": w, "points": round(pts, 2), "max_points": round(100 * w / total_w, 2)})
    return round(acc, 1), breakdown


_rank_locks: dict[int, threading.Lock] = defaultdict(threading.Lock)


def rerank_job(job_id: int) -> None:
    """Ordinal ranking by score desc; ties broken by lower cost-to-ability ratio, then submission time.
    Serialised per job so concurrent workers cannot commit interleaved (duplicate) ranks."""
    with _rank_locks[job_id]:
        _rerank(job_id)


def _rerank(job_id: int) -> None:
    db.session.expire_all()
    apps = (Application.query.filter(Application.job_id == job_id, Application.suitability_score.isnot(None),
                                     Application.status != "withdrawn", Application.hold_status.is_distinct_from("withdrawn"))
            .all())
    apps.sort(key=lambda a: (-(a.suitability_score or 0), a.cost_to_ability_ratio or 1e9, a.submitted_at))
    for i, a in enumerate(apps, start=1):
        a.rank = i
    Application.query.filter(Application.job_id == job_id,
                             db.or_(Application.suitability_score.is_(None), Application.status == "withdrawn",
                                    Application.hold_status == "withdrawn")) \
        .update({"rank": None}, synchronize_session=False)
    db.session.commit()


def car_band(ratio: float | None, market_ratio: float | None = None) -> dict:
    """Qualitative band for the cost-to-ability ratio, relative to the market ratio where known."""
    if ratio is None:
        return {"label": "Unknown", "level": "none"}
    ref = market_ratio or 20.0
    if ratio <= ref * 0.85:
        return {"label": "Optimal Value", "level": "optimal"}
    if ratio <= ref:
        return {"label": "Efficient", "level": "efficient"}
    if ratio <= ref * 1.2:
        return {"label": "Acceptable", "level": "acceptable"}
    return {"label": "Premium Cost", "level": "premium"}
