"""Applicant-pool reference ranges: the middle half of a job's scores is the pool's "normal range".

Same rule as the frontend's lib/stats.ts poolStats (quartiles by linear interpolation, one decimal rounded half up,
no range below four values), so a count made here always matches the bars drawn in the browser."""
import math

MIN_POOL = 4


def _round1(x: float) -> float:
    return math.floor(x * 10 + 0.5) / 10


def _quantile(v: list[float], q: float) -> float:
    pos = (len(v) - 1) * q
    lo, hi = math.floor(pos), math.ceil(pos)
    return _round1(v[lo] + (v[hi] - v[lo]) * (pos - lo))


def pool_stats(values) -> dict | None:
    v = sorted(float(x) for x in values if isinstance(x, (int, float)) and math.isfinite(x))
    if len(v) < MIN_POOL:
        return None
    return {"n": len(v), "p25": _quantile(v, 0.25), "median": _quantile(v, 0.5), "p75": _quantile(v, 0.75)}


def pool_scores(applications) -> list[float]:
    """Scores that make up a job's pool: scored applications the candidate has not withdrawn."""
    return [a.suitability_score for a in applications if a.suitability_score is not None and a.status != "withdrawn"]


def range_counts(scores: list[float], stats: dict | None) -> tuple[int, int]:
    """(in range, above range) counts for the pool."""
    if not stats:
        return 0, 0
    return (sum(1 for s in scores if stats["p25"] <= s <= stats["p75"]), sum(1 for s in scores if s > stats["p75"]))


def criteria_rows(raw) -> list[dict]:
    """Well-formed criterion rows only: one bad evaluation must not break every comparison in the company."""
    if not isinstance(raw, list):
        return []
    return [c for c in raw if isinstance(c, dict) and isinstance(c.get("name"), str)
            and isinstance(c.get("score"), (int, float)) and not isinstance(c.get("score"), bool)]


def job_pool(job) -> dict:
    """Everything the charts need about a job's pool, from applications already loaded with the job."""
    peers = [a for a in job.applications if a.suitability_score is not None and a.status != "withdrawn"]
    criteria: dict[str, list[float]] = {}
    for a in peers:
        for cr in criteria_rows((a.evaluation_json or {}).get("criteria")):
            criteria.setdefault(cr["name"], []).append(cr["score"])
    return {"job_id": job.job_id, "score": [a.suitability_score for a in peers], "criteria": criteria,
            "car": [a.cost_to_ability_ratio for a in peers if a.cost_to_ability_ratio],
            "points": [{"id": a.application_id, "score": a.suitability_score, "salary": a.salary_used,
                        "car": a.cost_to_ability_ratio} for a in peers]}
