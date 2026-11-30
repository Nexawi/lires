"""End-to-end evaluation pipeline (Report §4.4 sequence diagram, §5.2.9 overall workflow).

upload → validate → extract text → LLM parse → store profile & skills → LLM evaluate against rubric
→ weighted score → market benchmark → cost-to-ability ratio → rerank batch → generate report.

Invariants (from the code review):
  • A human hiring stage (shortlisted/interview/hold/rejected/hired) is parked in `hold_status` while the
    pipeline runs and is always restored afterwards — re-scoring never erases a decision.
  • An application is claimed with a compare-and-set before it is queued, so two workers never process it.
  • A portal submission never overwrites an existing candidate record, and a verified profile is never
    overwritten by an automatic merge.
"""
from __future__ import annotations

import logging
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from flask import current_app

from ..extensions import db
from ..models import HUMAN_STAGES, Application, Candidate, SkillProfile, cut, utcnow
from .audit import audit
from .events import record_event
from .llm_engine import LLMEngine, recommendation_for, tier_for
from .scoring import rerank_job, weighted_score
from .storage import delete_file
from .text_extraction import ExtractionError, extract_text

log = logging.getLogger("lires.pipeline")


class DuplicateApplication(ExtractionError):
    pass


def services():
    return current_app.extensions["lires"]


# --------------------------------------------------------------------------------------
# Queueing
# --------------------------------------------------------------------------------------
def claim(app: Application, note: str = "Queued") -> bool:
    """Atomically move an application into 'processing' (compare-and-set on the current status).
    Returns False when it is already being processed or is finalized."""
    if app.finalized or app.status == "processing" or "withdrawn" in (app.status, app.hold_status):
        return False  # a withdrawn application is never re-run: its CV must not go to the AI again
    old = app.status
    hold = old if old in HUMAN_STAGES else app.hold_status
    n = (Application.query
         .filter(Application.application_id == app.application_id, Application.status == old)
         .update({"status": "processing", "stage_note": note, "hold_status": hold, "error": None},
                 synchronize_session=False))
    db.session.commit()
    db.session.refresh(app)
    return n == 1


def claim_many(apps: list[Application], note: str = "Queued") -> list[int]:
    return [a.application_id for a in apps if claim(a, note)]


def submit(application_ids: list[int]):
    """Run already-claimed applications (background pool, or inline when ASYNC_PROCESSING=False)."""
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


def recover_stuck() -> int:
    """Re-queue applications left in 'received'/'processing' by a restart or crash."""
    stuck = Application.query.filter(Application.status.in_(("received", "processing")),
                                     Application.finalized.is_(False)).all()
    for a in [a for a in stuck if a.hold_status == "withdrawn"]:  # withdrawn mid-run: finish the withdrawal
        a.status, a.hold_status, a.stage_note = "withdrawn", None, "Withdrawn"
        stuck.remove(a)
    ids = [a.application_id for a in stuck]
    for a in stuck:
        a.stage_note = "Re-queued after restart"
    db.session.commit()
    if ids:
        log.info("recovering %d stuck application(s)", len(ids))
        submit(ids)
    return len(ids)


def _stage(app: Application, note: str):
    app.stage_note = note
    db.session.commit()


def _finish_status(app: Application) -> str:
    status = app.hold_status or "evaluated"
    app.hold_status = None
    return status


# --------------------------------------------------------------------------------------
# Pipeline
# --------------------------------------------------------------------------------------
def process_application(application_id: int, user_id: int | None = None):
    app = db.session.get(Application, application_id)
    if app is None or app.finalized:
        return app
    if app.status != "processing":  # direct call (seed / CLI) — park any human stage first
        if app.status in HUMAN_STAGES:
            app.hold_status = app.status
        app.status = "processing"
    app.error = None
    svc = services()
    engine: LLMEngine = svc["engine"]
    t0 = time.time()
    first_time = app.evaluated_at is None  # re-scores don't re-notify the candidate
    if first_time and not any(e.status == "processing" for e in app.events):
        record_event(app, "processing")
    _stage(app, "Extracting resume text")

    try:
        cand = app.candidate
        if not cand.resume_text:
            cand.resume_text = extract_text(cand.resume_path)
            db.session.commit()
        # Read the CV once: if the candidate replaces it mid-run, this run stays consistent with `version`.
        text, version = cand.resume_text, cand.cv_version

        # 1. semantic parsing (FR-02)
        if cand.user_id is not None:
            # registered candidate (v2): parsed once per CV version, identity is what they typed, never merged.
            # Applications started together wait for one parse instead of each sending the CV to the LLM.
            with _parse_locks[cand.candidate_id]:
                db.session.refresh(cand)
                profile = _parse_registered(app, cand, engine, text, version)
        else:
            # company-uploaded CV (v1 behaviour) — skipped for HR-verified profiles
            if not cand.verified:
                _stage(app, "LLM semantic parsing")
                parsed = engine.parse_resume(text)
                profile = {**parsed.data, "_engine": parsed.engine}
                _apply_profile(cand, profile, keep_identity=(app.source == "portal"))
                app = _dedupe(app)
                cand = app.candidate
            profile = cand.parsed_data_json or {}

        # 2. evaluation against the job rubric (FR-04)
        _stage(app, "Scoring against rubric")
        job = app.job
        job_dict = job.to_dict(stats=False)
        ev = engine.evaluate(profile, text, job_dict)
        score, breakdown = weighted_score(ev.data["criteria"], job_dict["criteria"])

        # 3. market benchmark + cost-to-ability ratio (FR-08, FR-09)
        _stage(app, "Market benchmarking")
        if cand.expected_salary:
            salary, source = cand.expected_salary, "resume"
        else:
            salary, source = svc["bench"].market_salary(job.title), "market"

        app.suitability_score = score
        app.cost_to_ability_ratio = engine.compute_cost_to_ability_ratio(salary, score)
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
            "parse_engine": profile.get("_engine"),
            "usage": ev.usage,
        }
        app.status = _finish_status(app)
        app.cv_version = version
        if app.status == "evaluated" and first_time:
            record_event(app, "evaluated")
        app.evaluated_at = utcnow()
        app.processing_ms = int((time.time() - t0) * 1000)
        app.stage_note = "Completed"
        db.session.commit()
    except ExtractionError as exc:
        return _fail(application_id, str(exc), t0)
    except Exception as exc:  # noqa: BLE001
        log.exception("evaluation failed for application %s", application_id)
        # never store str(exc): DB errors embed SQL parameters (resume-derived PII) — review finding I5
        return _fail(application_id, f"Evaluation error ({exc.__class__.__name__}). Details are in the server log.", t0)

    # post-processing failures must not turn a successful evaluation into "failed"
    try:
        rerank_job(app.job_id)
        from .reports import upsert_report
        upsert_report(app, user_id)
    except Exception:  # noqa: BLE001
        log.exception("ranking/report step failed for application %s", application_id)
        db.session.rollback()
        app = db.session.get(Application, application_id)
        app.stage_note = "Completed — report pending (regenerate from the report page)"
        db.session.commit()
    audit("application.evaluated", "application", app.application_id, user_id,
          score=app.suitability_score, engine=app.engine, ms=app.processing_ms, company_id=app.job.company_id)
    if app.status != "withdrawn":
        from .notify import on_evaluated
        on_evaluated(app, first_time=first_time)
    return app


_parse_locks: dict[int, threading.Lock] = defaultdict(threading.Lock)


def _parse_registered(app: Application, cand: Candidate, engine: LLMEngine, text: str, version: int) -> dict:
    """Profile for CV `version`: reuse a stored parse of that version, otherwise ask the LLM once."""
    if cand.parse_cv_version == version and cand.cv_version == version:
        return dict(cand.parsed_data_json or {})
    _stage(app, "LLM semantic parsing")
    parsed = engine.parse_resume(text)
    profile = {**parsed.data, "_engine": parsed.engine}
    # The CV may have been replaced while the LLM was reading the old one: only store this parse if the candidate
    # still has the same CV (row locked on Postgres until the commit). Otherwise use it for this run only.
    db.session.refresh(cand, with_for_update=True)
    if cand.cv_version == version:
        _apply_profile(cand, profile, keep_identity=True)
        cand.parse_cv_version, cand.parsed_at = version, utcnow()
    db.session.commit()
    return profile


def _fail(application_id: int, msg: str, t0: float):
    db.session.rollback()
    app = db.session.get(Application, application_id)
    if app is None:
        return None
    held = app.hold_status
    # keep a human decision visible; the error message still flags the failed re-run
    app.status = held or "failed"
    app.hold_status = None
    app.error, app.stage_note = msg[:500], "Failed"
    app.processing_ms = int((time.time() - t0) * 1000)
    first_failure = app.status == "failed" and not any(e.status == "failed" for e in app.events)
    if first_failure:
        record_event(app, "failed")
    db.session.commit()
    audit("application.failed", "application", app.application_id, None, error=msg[:200],
          company_id=app.job.company_id)
    if first_failure:
        from .notify import on_failed
        on_failed(app)
    return app


# --------------------------------------------------------------------------------------
# Profile handling
# --------------------------------------------------------------------------------------
def _apply_profile(cand: Candidate, p: dict, keep_identity: bool = False):
    """Store the parsed profile. `keep_identity` (portal submissions) keeps what the applicant typed."""
    if not keep_identity and p.get("name") and p["name"] != "Unknown Candidate":
        cand.name = cut(p["name"], 160)
    if not cand.email and p.get("email"):
        cand.email = cut(p["email"].lower(), 160)
    if not cand.phone and p.get("phone"):
        cand.phone = cut(p["phone"], 60)
    cand.location = cut(p.get("location"), 120) or cand.location
    cand.current_title = cut(p.get("current_title"), 160) or cand.current_title
    cand.years_experience = p.get("years_experience")
    edu = p.get("education") or []
    first = edu[0].get("degree") if edu and isinstance(edu[0], dict) else None
    cand.education = cut(first or (p.get("highest_education_level") or "").title(), 200)
    sal = p.get("expected_salary_bhd")
    if sal and not cand.expected_salary:
        cand.expected_salary = sal
    cand.parsed_data_json = dict(p)
    _replace_auto_skills(cand, p.get("skills", []), "llm" if "Ollama" in str(p.get("_engine")) else "heuristic")
    db.session.commit()


def _replace_auto_skills(cand: Candidate, skills: list[dict], source: str):
    manual = {s.skill_name for s in cand.skills if s.source == "manual"}
    for s in [s for s in cand.skills if s.source != "manual"]:
        cand.skills.remove(s)  # delete-orphan removes the row
    for s in skills:
        if s["name"] not in manual:
            cand.skills.append(SkillProfile(skill_name=cut(s["name"], 120), proficiency_level=s.get("proficiency"),
                                            years=s.get("years"), source=source))


def _dedupe(app: Application) -> Application:
    """Link an application to an existing person with the same email (FR-07 organisational view).

    Safety rules (review finding C2):
      • portal submissions are never merged automatically — anyone can type any email; HR sees a flag instead
      • a verified profile is never overwritten; the new resume is discarded in favour of the verified one
      • skills are re-parented through the relationship so the cascade cannot delete them
      • superseded resume files are deleted so erasure stays complete
    """
    cand = app.candidate
    if not cand.email:
        return app
    # v2: only company-private records of the same company are merged; registered profiles never are
    if cand.user_id is not None:
        return app
    other = (Candidate.query.filter(db.func.lower(Candidate.email) == cand.email.lower(),
                                    Candidate.candidate_id != cand.candidate_id,
                                    Candidate.company_id == cand.company_id, Candidate.user_id.is_(None))
             .order_by(Candidate.candidate_id).first())
    if other is None:
        return app

    clash = Application.query.filter_by(candidate_id=other.candidate_id, job_id=app.job_id).first()
    if clash is not None:
        _strip_pii(cand)
        raise DuplicateApplication(f"Duplicate: {other.name} already applied to this job "
                                   f"(tracking {clash.tracking_code}).")

    if app.source == "portal":
        pdj = dict(cand.parsed_data_json or {})
        pdj["possible_duplicate_of"] = other.candidate_id
        cand.parsed_data_json = pdj
        db.session.commit()
        return app

    if other.verified:
        delete_file(cand.resume_path, cand.storage_object)  # keep the verified profile & resume
    else:
        delete_file(other.resume_path, other.storage_object)  # newer resume supersedes the older one
        other.resume_path, other.resume_filename = cand.resume_path, cand.resume_filename
        other.storage_object = cand.storage_object
        other.resume_text, other.parsed_data_json = cand.resume_text, cand.parsed_data_json
        for attr in ("name", "phone", "location", "current_title", "years_experience", "education"):
            setattr(other, attr, getattr(cand, attr) or getattr(other, attr))
        other.expected_salary = cand.expected_salary or other.expected_salary
        manual = {s.skill_name for s in other.skills if s.source == "manual"}
        for s in [s for s in other.skills if s.source != "manual"]:
            other.skills.remove(s)
        for s in list(cand.skills):
            if s.skill_name not in manual:
                s.candidate = other  # back_populates moves it between collections — no cascade delete
    app.candidate = other
    db.session.flush()
    db.session.delete(cand)
    db.session.commit()
    db.session.refresh(app)
    return app


def _strip_pii(cand: Candidate):
    """Rejected duplicate: keep only what HR needs to see the failure, drop the resume and parsed data."""
    delete_file(cand.resume_path, cand.storage_object)
    cand.resume_path = cand.storage_object = None
    cand.resume_text = None
    cand.parsed_data_json = {}
    for s in list(cand.skills):
        cand.skills.remove(s)
    db.session.commit()


def make_engine_bundle(cfg) -> dict:
    from .benchmark import MarketBenchmarkService
    return {
        "engine": LLMEngine(cfg),
        "bench": MarketBenchmarkService(cfg),
        "executor": ThreadPoolExecutor(max_workers=cfg["WORKERS"], thread_name_prefix="lires-pipeline"),
        # email has its own workers so a slow SMTP server never delays AI evaluations
        "mail_executor": ThreadPoolExecutor(max_workers=2, thread_name_prefix="lires-mail"),
    }
