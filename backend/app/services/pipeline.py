"""End-to-end evaluation pipeline (Report §4.4 sequence diagram, §5.2.9 overall workflow).

upload → validate → extract text → LLM parse → store profile & skills → LLM evaluate against rubric
→ weighted score → market benchmark → cost-to-ability ratio → rerank batch → generate report.
"""
from __future__ import annotations

import logging
import time
from concurrent.futures import ThreadPoolExecutor

from flask import current_app

from ..extensions import db
from ..models import Application, Candidate, SkillProfile, utcnow
from .audit import audit
from .llm_engine import LLMEngine, recommendation_for, tier_for
from .scoring import rerank_job, weighted_score
from .text_extraction import ExtractionError, extract_text

log = logging.getLogger("lires.pipeline")


def services():
    return current_app.extensions["lires"]


def submit(application_ids: list[int]):
    """Queue applications for processing (background pool, or inline when ASYNC_PROCESSING=False)."""
    app = current_app._get_current_object()
    if not app.config["ASYNC_PROCESSING"]:
        for aid in application_ids:
            process_application(aid)
        return
    pool: ThreadPoolExecutor = app.extensions["lires"]["executor"]
    for aid in application_ids:
        pool.submit(_run_in_context, app, aid)


def _run_in_context(app, aid):
    with app.app_context():
        try:
            process_application(aid)
        except Exception:  # noqa: BLE001
            log.exception("pipeline crashed for application %s", aid)
        finally:
            db.session.remove()


def _stage(app: Application, note: str):
    app.stage_note = note
    db.session.commit()


def process_application(application_id: int, force: bool = False, user_id: int | None = None):
    app = db.session.get(Application, application_id)
    if app is None:
        return None
    if app.finalized and not force:
        return app
    svc = services()
    engine: LLMEngine = svc["engine"]
    t0 = time.time()
    app.status, app.error = "processing", None
    _stage(app, "Extracting resume text")
    cand = app.candidate
    job = app.job

    try:
        # 1. text extraction (pdfplumber / python-docx)
        if not cand.resume_text:
            cand.resume_text = extract_text(cand.resume_path)
        text = cand.resume_text

        # 2. semantic parsing (FR-02)
        if not cand.verified:
            _stage(app, "LLM semantic parsing")
            parsed = engine.parse_resume(text)
            profile = {**parsed.data, "_engine": parsed.engine}
            _apply_profile(cand, profile)
            app = _dedupe(app)
            cand = app.candidate
        else:
            profile = cand.parsed_data_json or {}

        # 3. evaluation against job rubric (FR-04)
        _stage(app, "Scoring against rubric")
        job_dict = job.to_dict(stats=False)
        ev = engine.evaluate(profile, text, job_dict)
        score, breakdown = weighted_score(ev.data["criteria"], job_dict["criteria"])

        # 4. market benchmark + cost-to-ability ratio (FR-08, FR-09)
        _stage(app, "Market benchmarking")
        bench = svc["bench"]
        if cand.expected_salary:
            salary, source = cand.expected_salary, "resume"
        else:
            salary, source = bench.market_salary(job.title), "market"
        car = engine.compute_cost_to_ability_ratio(salary, score)

        app.suitability_score = score
        app.cost_to_ability_ratio = car
        app.salary_used, app.salary_source = salary, source
        app.engine = ev.engine
        app.evaluation_json = {
            "criteria": breakdown,
            "strengths": ev.data.get("strengths", []),
            "gaps": ev.data.get("gaps", []),
            "summary": ev.data.get("summary", ""),
            "interview_questions": ev.data.get("interview_questions", []),
            "recommendation": recommendation_for(score, job.threshold or 75),
            "tier": tier_for(score),
            "engine": ev.engine,
            "parse_engine": (cand.parsed_data_json or {}).get("_engine"),
            "usage": ev.usage,
        }
        if app.status in ("processing", "received", "failed"):
            app.status = "evaluated"
        app.evaluated_at = utcnow()
        app.processing_ms = int((time.time() - t0) * 1000)
        app.stage_note = "Completed"
        db.session.commit()

        rerank_job(job.job_id)

        # 5. automated evaluation report (FR-09)
        from .reports import upsert_report
        upsert_report(app, user_id)
        audit("application.evaluated", "application", app.application_id, user_id,
              score=score, engine=ev.engine, ms=app.processing_ms)
        return app

    except ExtractionError as exc:
        return _fail(app, str(exc), t0)
    except Exception as exc:  # noqa: BLE001
        log.exception("evaluation failed")
        db.session.rollback()
        app = db.session.get(Application, application_id)
        return _fail(app, f"Evaluation error: {exc.__class__.__name__}: {exc}"[:500], t0)


def _fail(app: Application, msg: str, t0: float):
    app.status, app.error, app.stage_note = "failed", msg, "Failed"
    app.processing_ms = int((time.time() - t0) * 1000)
    db.session.commit()
    audit("application.failed", "application", app.application_id, None, error=msg[:200])
    return app


def _apply_profile(cand: Candidate, p: dict):
    if p.get("name") and (cand.name in (None, "", "Unknown Candidate") or not cand.verified):
        if p["name"] != "Unknown Candidate" or not cand.name:
            cand.name = p["name"]
    cand.email = cand.email or p.get("email")
    cand.phone = cand.phone or p.get("phone")
    cand.location = p.get("location") or cand.location
    cand.current_title = p.get("current_title") or cand.current_title
    cand.years_experience = p.get("years_experience")
    edu = p.get("education") or []
    cand.education = (edu[0].get("degree") if edu and isinstance(edu[0], dict) else None) or \
        (p.get("highest_education_level") or "").title()
    if p.get("expected_salary_bhd") and not cand.expected_salary:
        cand.expected_salary = p["expected_salary_bhd"]
    cand.parsed_data_json = dict(p)
    SkillProfile.query.filter(SkillProfile.candidate_id == cand.candidate_id,
                              SkillProfile.source != "manual").delete(synchronize_session=False)
    manual = {s.skill_name for s in SkillProfile.query.filter_by(candidate_id=cand.candidate_id, source="manual")}
    for s in p.get("skills", []):
        if s["name"] not in manual:
            db.session.add(SkillProfile(candidate_id=cand.candidate_id, skill_name=s["name"],
                                        proficiency_level=s.get("proficiency"), years=s.get("years"),
                                        source="llm" if "Ollama" in str(p.get("_engine", "llm")) else "heuristic"))
    db.session.commit()


def _dedupe(app: Application) -> Application:
    """If the parsed email belongs to an existing candidate, attach this application to that record so
    organisational comparison (FR-07) sees one person across batches."""
    cand = app.candidate
    if not cand.email:
        return app
    other = (Candidate.query.filter(Candidate.email == cand.email, Candidate.candidate_id != cand.candidate_id)
             .order_by(Candidate.candidate_id).first())
    if other is None:
        return app
    clash = Application.query.filter_by(candidate_id=other.candidate_id, job_id=app.job_id).first()
    if clash is not None:
        raise DuplicateApplication(f"Duplicate: {other.name} already applied to this job "
                                   f"(tracking {clash.tracking_code}).")
    # move the new resume onto the existing person
    other.resume_path, other.resume_filename = cand.resume_path, cand.resume_filename
    other.resume_text, other.parsed_data_json = cand.resume_text, cand.parsed_data_json
    for attr in ("name", "phone", "location", "current_title", "years_experience", "education"):
        setattr(other, attr, getattr(cand, attr) or getattr(other, attr))
    other.expected_salary = cand.expected_salary or other.expected_salary
    SkillProfile.query.filter_by(candidate_id=other.candidate_id).filter(SkillProfile.source != "manual") \
        .delete(synchronize_session=False)
    for s in cand.skills:
        s.candidate_id = other.candidate_id
    app.candidate_id = other.candidate_id
    db.session.flush()
    db.session.delete(cand)
    db.session.commit()
    db.session.refresh(app)
    return app


class DuplicateApplication(ExtractionError):
    pass


def make_engine_bundle(cfg) -> dict:
    from .benchmark import MarketBenchmarkService
    return {
        "engine": LLMEngine(cfg),
        "bench": MarketBenchmarkService(cfg),
        "executor": ThreadPoolExecutor(max_workers=cfg["WORKERS"], thread_name_prefix="lires-pipeline"),
    }
