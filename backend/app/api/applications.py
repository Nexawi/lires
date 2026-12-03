"""Resume upload, candidate evaluation/ranking, comparison and candidate data management
(FR-01, FR-02, FR-04..FR-07, FR-12; UC-01, UC-03, UC-04, UC-08)."""
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request
from flask_jwt_extended import current_user
from sqlalchemy.orm import joinedload

from ..extensions import db
from ..models import APPLICATION_STATUSES, Application, Candidate, JobPosting, SkillProfile, cut
from ..services.audit import audit
from ..services.events import record_event
from ..services.benchmark import multi_level, warm_benchmark_cache
from ..services.pool import job_pool
from ..services.loading import application_row_options
from ..services.pipeline import claim, claim_many, submit
from ..services.reports import comparison_csv, download_headers, leaderboard_csv, upsert_report
from ..services.skills_catalog import canonicalize
from ..services.storage import delete_file, push_to_supabase, save_upload
from ..services.text_extraction import allowed_file, sniff_ok
from .common import (MANAGERS, STAFF, company_id, err, get_scoped_or_404, qfloat, qint, roles, scope_company,
                     send_cv)

bp = Blueprint("applications", __name__)


def _bench():
    return current_app.extensions["lires"]["bench"]


def create_applications(job: JobPosting, files, user_id=None, source="recruiter", consent=True,
                        prefill: dict | None = None):
    cfg = current_app.config
    created, rejected = [], []
    for f in files:
        name = f.filename or "file"
        if not allowed_file(name, cfg["ALLOWED_EXTENSIONS"]):
            rejected.append({"file": name, "reason": "Unsupported format — only PDF and DOCX are accepted"})
            continue
        path, original = save_upload(f, cfg)
        size_mb = path.stat().st_size / 1024 / 1024
        if size_mb > cfg["MAX_FILE_MB"]:
            delete_file(str(path))
            rejected.append({"file": name, "reason": f"File exceeds {cfg['MAX_FILE_MB']} MB limit"})
            continue
        if not sniff_ok(path):
            delete_file(str(path))
            rejected.append({"file": name, "reason": "File content does not match its extension"})
            continue
        obj = push_to_supabase(path, cfg)
        stem = Path(original).stem.replace("_", " ").replace("-", " ")
        pf = prefill or {}
        cand = Candidate(name=cut(pf.get("name") or stem.title(), 160) or "Unknown Candidate", resume_path=str(path),
                         resume_filename=original, storage_object=obj, consent=consent,
                         email=cut((pf.get("email") or "").lower(), 160), phone=cut(pf.get("phone"), 60),
                         expected_salary=pf.get("expected_salary"), company_id=job.company_id)
        db.session.add(cand)
        db.session.flush()
        app = Application(candidate_id=cand.candidate_id, job_id=job.job_id, status="received",
                          stage_note="Queued", uploaded_by=user_id, source=source)
        db.session.add(app)
        db.session.flush()
        created.append(app)
    db.session.commit()
    return created, rejected


@bp.post("/applications/upload")
@roles(*STAFF)
def upload():
    jid = qint("job_id", 0, request.form)
    job = scope_company(JobPosting.query.filter(JobPosting.job_id == jid), JobPosting).first()
    if job is None:
        return err("Select a valid job posting")
    if job.status == "closed":
        return err("This job posting is closed")
    files = request.files.getlist("files")
    if not files:
        return err("No files received")
    if len(files) > current_app.config["MAX_BATCH_FILES"]:
        return err(f"You can upload up to {current_app.config['MAX_BATCH_FILES']} files at once")
    created, rejected = create_applications(job, files, current_user.user_id)
    audit("resume.uploaded", "job", job.job_id, current_user.user_id, count=len(created), rejected=len(rejected))
    submit(claim_many(created))
    return jsonify(created=[a.to_dict(with_eval=False) for a in created], rejected=rejected), 201


@bp.get("/applications")
@roles(*STAFF)
def leaderboard():
    q = scope_company(Application.query.join(Candidate), Application)
    a = request.args
    job_id, min_score, max_car = qint("job_id"), qfloat("min_score"), qfloat("max_car")
    exp_min, exp_max = qfloat("exp_min"), qfloat("exp_max")
    if job_id is not None:
        q = q.filter(Application.job_id == job_id)
    if a.get("status"):
        q = q.filter(Application.status.in_(a["status"].split(",")))
    if min_score is not None:
        q = q.filter(Application.suitability_score >= min_score)
    if max_car is not None:
        q = q.filter(Application.cost_to_ability_ratio <= max_car)
    if exp_min is not None:
        q = q.filter(Candidate.years_experience >= exp_min)
    if exp_max is not None:
        q = q.filter(Candidate.years_experience <= exp_max)
    if a.get("q"):
        like = f"%{a['q']}%"
        skill_ids = db.session.query(SkillProfile.candidate_id).filter(SkillProfile.skill_name.ilike(like))
        q = q.filter(db.or_(Candidate.name.ilike(like), Candidate.email.ilike(like),
                            Candidate.current_title.ilike(like), Candidate.candidate_id.in_(skill_ids)))
    sort = a.get("sort", "rank")
    order = {
        "rank": [Application.rank.is_(None), Application.rank.asc(), Application.submitted_at.desc()],
        "score": [Application.suitability_score.desc().nullslast()],
        "car": [Application.cost_to_ability_ratio.asc().nullslast()],
        "recent": [Application.submitted_at.desc()],
        "name": [Candidate.name.asc()],
    }.get(sort, [Application.rank.asc()])
    q = q.order_by(*order).options(*application_row_options())
    items = q.all()
    if a.get("edu"):  # education minimum filter (level order)
        from ..services.llm_engine import EDU_LEVELS
        need = EDU_LEVELS.index(a["edu"]) if a["edu"] in EDU_LEVELS else 0
        items = [x for x in items if EDU_LEVELS.index(
            (x.candidate.parsed_data_json or {}).get("highest_education_level", "none")
            if (x.candidate.parsed_data_json or {}).get("highest_education_level") in EDU_LEVELS else "none") >= need]
    total = len(items)
    page, per = max(1, qint("page", 1)), max(1, min(200, qint("per_page", 25)))
    page_items = items[(page - 1) * per: page * per]
    pool = None
    if job_id is not None:  # the whole job's pool, whatever the filters: the reference range for the score bars
        pool = [s for (s,) in scope_company(db.session.query(Application.suitability_score), Application).filter(
            Application.job_id == job_id, Application.suitability_score.isnot(None),
            Application.status != "withdrawn")]
    return jsonify(items=[x.to_dict() for x in page_items], total=total, page=page, per_page=per,
                   statuses=APPLICATION_STATUSES, pool=pool)


@bp.get("/applications/poll")
@roles(*STAFF)
def poll():
    ids = [int(i) for i in (request.args.get("ids") or "").split(",") if i.strip().isdigit()][:200]  # noqa
    apps = scope_company(Application.query.filter(Application.application_id.in_(ids)), Application).all() if ids else []
    return jsonify(items=[{"application_id": x.application_id, "status": x.status, "stage_note": x.stage_note,
                           "suitability_score": x.suitability_score, "rank": x.rank, "error": x.error,
                           "candidate_name": x.candidate.name, "candidate_id": x.candidate_id,
                           "cost_to_ability_ratio": x.cost_to_ability_ratio, "engine": x.engine,
                           "processing_ms": x.processing_ms} for x in apps])


@bp.get("/applications/recent")
@roles(*STAFF)
def recent():
    apps = (scope_company(Application.query, Application).order_by(Application.submitted_at.desc())
            .options(*application_row_options()).limit(40).all())
    return jsonify(items=[x.to_dict(with_eval=False) for x in apps])


@bp.get("/applications/<int:aid>")
@roles(*STAFF)
def get_application(aid):
    app = get_scoped_or_404(Application, aid)
    d = app.to_dict()
    d["candidate"] = app.candidate.to_dict(full=True)
    d["job"] = app.job.to_dict(stats=True)
    if app.suitability_score is not None:
        d["benchmark"] = multi_level(app, _bench())
    d["pool"] = job_pool(app.job)
    d["events"] = [e.to_dict() for e in app.events]
    return jsonify(application=d)


@bp.patch("/applications/<int:aid>")
@roles(*STAFF)
def update_application(aid):
    app = get_scoped_or_404(Application, aid)
    b = request.get_json(silent=True) or {}
    changed = None
    if "status" in b:
        if current_user.role not in MANAGERS:
            return err("Only HR Managers can change the hiring stage", 403)
        problem = _stage_problem(app, b["status"])
        if problem:
            return err(*problem)
        old = app.status
        if old != b["status"]:
            app.status = b["status"]
            record_event(app, app.status, current_user.user_id)
            changed = (old, app.status)
        audit("application.status", "application", aid, current_user.user_id, old=old, new=app.status, commit=False)
    if "notes" in b:
        app.notes = str(b["notes"])[:4000]
        audit("application.notes", "application", aid, current_user.user_id, commit=False)
    db.session.commit()
    if changed:
        from ..services.notify import on_stage_changed
        on_stage_changed(app, *changed)
    return jsonify(application=app.to_dict())


def _stage_problem(app: Application, new: str):
    if new not in APPLICATION_STATUSES or new in ("processing", "received"):
        return ("Invalid status",)
    if new == "withdrawn":
        return ("Only the candidate can withdraw an application",)
    if new == "interview" and app.status != "interview":
        return ("Schedule an interview to move a candidate to the Interview stage (Leaderboard → Schedule interview)",)
    if app.status == "withdrawn" or app.hold_status == "withdrawn":
        return ("The candidate withdrew this application", 409)
    return None


@bp.post("/applications/bulk-status")
@roles(*MANAGERS)
def bulk_status():
    b = request.get_json(silent=True) or {}
    if b.get("status") not in APPLICATION_STATUSES or b["status"] in ("processing", "received", "withdrawn"):
        return err("Invalid status")
    if b["status"] == "interview":
        return err("Schedule an interview to move candidates to the Interview stage (use Schedule interviews)")
    apps = scope_company(Application.query.filter(Application.application_id.in_(b.get("ids") or [])),
                         Application).all()
    changed = []
    for x in apps:
        if x.status == "withdrawn" or x.hold_status == "withdrawn" or x.status == b["status"]:
            continue
        changed.append((x, x.status))
        x.status = b["status"]
        record_event(x, x.status, current_user.user_id)
    db.session.commit()
    from ..services.notify import on_stage_changed
    for x, old in changed:
        on_stage_changed(x, old, x.status)
    audit("application.bulk_status", "application", None, current_user.user_id,
          ids=[x.application_id for x in apps], status=b["status"])
    return jsonify(updated=len(changed))


@bp.post("/applications/<int:aid>/reevaluate")
@roles(*STAFF)
def reevaluate(aid):
    app = get_scoped_or_404(Application, aid)
    if app.finalized:
        return err("This evaluation is finalized and can no longer be changed", 409)
    if "withdrawn" in (app.status, app.hold_status):
        return err("The candidate withdrew this application", 409)
    if not claim(app, "Queued for re-evaluation"):
        return err("This application is already being processed", 409)
    audit("application.reevaluate", "application", aid, current_user.user_id)
    submit([aid])
    return jsonify(application=app.to_dict(with_eval=False))


@bp.post("/applications/<int:aid>/finalize")
@roles(*MANAGERS)
def finalize(aid):
    app = get_scoped_or_404(Application, aid)
    if app.suitability_score is None:
        return err("Only evaluated applications can be finalized")
    if not app.finalized:
        upsert_report(app, current_user.user_id)
        app.finalized = True
        db.session.commit()
        audit("application.finalized", "application", aid, current_user.user_id,
              content_hash=app.report.content_hash if app.report else None)
    return jsonify(application=app.to_dict())


@bp.delete("/applications/<int:aid>")
@roles(*MANAGERS)
def delete_application(aid):
    app = get_scoped_or_404(Application, aid)
    if app.finalized:
        return err("Finalized evaluations cannot be deleted", 403)
    job_id = app.job_id
    audit("application.deleted", "application", aid, current_user.user_id, commit=False)
    db.session.delete(app)
    db.session.commit()
    from ..services.scoring import rerank_job
    rerank_job(job_id)
    return jsonify(deleted=True)


@bp.get("/applications/export.csv")
@roles(*STAFF)
def export_leaderboard():
    q = scope_company(Application.query.filter(Application.suitability_score.isnot(None)), Application)
    job_id = qint("job_id")
    if job_id is not None:
        q = q.filter(Application.job_id == job_id)
    apps = q.order_by(Application.job_id, Application.rank).all()
    audit("export.leaderboard_csv", "job", request.args.get("job_id", type=int), current_user.user_id, rows=len(apps))
    return Response(leaderboard_csv(apps), mimetype="text/csv",
                    headers=download_headers("LIRES_leaderboard.csv"))


# ---------------- Comparison (FR-06 local, FR-07 organisational, FR-08 market) ----------------
def _compare_apps():
    ids = request.args.get("ids") or ",".join(str(i) for i in (request.get_json(silent=True) or {}).get("ids", []))
    id_list = [int(i) for i in ids.split(",") if i.strip().isdigit()][:4]
    apps = (scope_company(Application.query.filter(Application.application_id.in_(id_list)), Application)
            .options(*application_row_options(),
                     joinedload(Application.candidate).selectinload(Candidate.applications)
                     .joinedload(Application.job),
                     joinedload(Application.job).selectinload(JobPosting.applications)).all())
    apps.sort(key=lambda x: id_list.index(x.application_id))
    return apps


@bp.route("/compare", methods=["GET", "POST"])
@roles(*STAFF)
def compare():
    apps = [a for a in _compare_apps() if a.suitability_score is not None]
    if len(apps) < 2:
        return err("Select at least two evaluated candidates to compare")
    svc = _bench()
    cache = warm_benchmark_cache(apps, svc)  # company and market lookups shared by all compared candidates
    out = []
    for a in apps:
        d = a.to_dict()
        d["benchmark"] = multi_level(a, svc, cache)
        out.append(d)
    best = max(apps, key=lambda a: a.suitability_score)
    cheapest = min((a for a in apps if a.cost_to_ability_ratio), key=lambda a: a.cost_to_ability_ratio, default=None)
    return jsonify(items=out, insights={
        "best_score": {"application_id": best.application_id, "name": best.candidate.name,
                       "score": best.suitability_score},
        "best_value": {"application_id": cheapest.application_id, "name": cheapest.candidate.name,
                       "car": cheapest.cost_to_ability_ratio} if cheapest else None,
        "same_job": len({a.job_id for a in apps}) == 1,
    }, pool=job_pool(apps[0].job))


@bp.get("/compare/export.csv")
@roles(*STAFF)
def compare_export():
    apps = _compare_apps()
    audit("export.comparison_csv", None, None, current_user.user_id, ids=[a.application_id for a in apps])
    return Response(comparison_csv(apps), mimetype="text/csv",
                    headers=download_headers("LIRES_comparison.csv"))


# ---------------- Candidate profile verification & data rights ----------------
@bp.get("/candidates")
@roles(*STAFF)
def list_candidates():
    q = scope_company(Candidate.query, Candidate)
    if request.args.get("q"):
        like = f"%{request.args['q']}%"
        q = q.filter(db.or_(Candidate.name.ilike(like), Candidate.email.ilike(like)))
    rows = q.order_by(Candidate.created_at.desc()).limit(200).all()
    cid = company_id()
    return jsonify(items=[{**c.to_dict(), "applications": [a.to_dict(with_candidate=False, with_eval=False)
                                                           for a in _company_apps(c, cid)]} for c in rows])


def _company_apps(c: Candidate, cid: int) -> list[Application]:
    """A registered candidate may apply to several companies; each company sees only its own applications."""
    return [a for a in c.applications if a.job and a.job.company_id == cid]


@bp.get("/candidates/<int:cid>")
@roles(*STAFF)
def get_candidate(cid):
    c = get_scoped_or_404(Candidate, cid)
    return jsonify(candidate={**c.to_dict(full=True),
                              "applications": [a.to_dict(with_candidate=False) for a in _company_apps(c, company_id())]})


@bp.put("/candidates/<int:cid>")
@roles(*STAFF)
def update_candidate(cid):
    """HR verification of the LLM-parsed profile; edited skills are stored with source='manual'."""
    c = get_scoped_or_404(Candidate, cid)
    if c.user_id is not None:
        return err("Registered candidates manage their own profile. Their parsed profile comes from their CV.", 403)
    b = request.get_json(silent=True) or {}
    sizes = {"name": 160, "email": 160, "phone": 60, "location": 120, "current_title": 160, "education": 200}
    for f, n in sizes.items():
        if f in b:
            setattr(c, f, cut(b[f], n))
    if "email" in b and c.email:
        c.email = c.email.lower()
    if "years_experience" in b:
        c.years_experience = qfloat("years_experience", None, b, 0, 60)
    if "expected_salary" in b:
        c.expected_salary = qfloat("expected_salary", None, b, 150, 20000)
    pdj = dict(c.parsed_data_json or {})
    if "highest_education_level" in b:
        from ..services.llm_engine import EDU_LEVELS
        if b["highest_education_level"] not in EDU_LEVELS:
            return err("Invalid education level")
        pdj["highest_education_level"] = b["highest_education_level"]
    if "skills" in b and isinstance(b["skills"], list):
        for s in list(c.skills):
            c.skills.remove(s)
        cleaned = []
        for s in b["skills"]:
            nm = canonicalize(str(s.get("skill_name") or s.get("name") or ""))
            if not nm or nm in {x[0] for x in cleaned}:
                continue
            raw = s.get("proficiency_level")
            try:
                lvl = 60.0 if raw in (None, "") else max(0.0, min(100.0, float(raw)))  # 0 stays 0
            except (TypeError, ValueError):
                return err(f"Invalid proficiency for {nm}")
            cleaned.append((nm, lvl, s.get("years")))
        for nm, lvl, yrs in cleaned:
            c.skills.append(SkillProfile(skill_name=cut(nm, 120), proficiency_level=lvl,
                                         years=yrs if isinstance(yrs, (int, float)) else None, source="manual"))
        pdj["skills"] = [{"name": nm, "proficiency": lvl} for nm, lvl, _ in cleaned]  # order preserved
    pdj.update({k: getattr(c, k) for k in ("name", "location", "current_title", "years_experience")})
    pdj["expected_salary_bhd"] = c.expected_salary
    c.parsed_data_json = pdj
    if "verified" in b:
        c.verified = b["verified"] is True or str(b["verified"]).lower() == "true"
    db.session.commit()
    audit("candidate.verified" if c.verified else "candidate.updated", "candidate", cid, current_user.user_id,
          fields=list(b.keys()))
    if b.get("reevaluate"):
        submit(claim_many([a for a in c.applications if not a.finalized], "Queued after profile verification"))
    return jsonify(candidate={**c.to_dict(full=True),
                              "applications": [a.to_dict(with_candidate=False) for a in _company_apps(c, company_id())]})


@bp.delete("/candidates/<int:cid>")
@roles(*MANAGERS)
def erase_candidate(cid):
    """Right to erasure (NFR-09, PDPL/GDPR): removes file, profile, skills, applications and reports."""
    c = get_scoped_or_404(Candidate, cid)
    if c.user_id is not None:  # the person's account is theirs: remove only this company's (non-finalized) applications
        mine = _company_apps(c, company_id())
        gone = [a for a in mine if not a.finalized]
        jobs = {a.job_id for a in gone}
        for a in gone:
            db.session.delete(a)
        audit("candidate.applications_removed", "candidate", cid, current_user.user_id, commit=False, count=len(gone))
        db.session.commit()
        from ..services.scoring import rerank_job
        for j in jobs:
            rerank_job(j)
        return jsonify(deleted_applications=len(gone), kept_finalized=len(mine) - len(gone))
    jobs = {a.job_id for a in c.applications}
    delete_file(c.resume_path, c.storage_object)
    audit("candidate.erased", "candidate", cid, current_user.user_id, commit=False, applications=len(c.applications))
    db.session.delete(c)
    db.session.commit()
    from ..services.scoring import rerank_job
    for j in jobs:
        rerank_job(j)
    return jsonify(deleted=True)


@bp.get("/candidates/<int:cid>/resume")
@roles(*STAFF)
def download_resume(cid):
    c = get_scoped_or_404(Candidate, cid)
    if not c.resume_path or c.resume_path.startswith("supabase://") or not Path(c.resume_path).exists():
        return err("Resume file not available", 404)
    audit("candidate.resume_download", "candidate", cid, current_user.user_id)
    return send_cv(c.resume_path, c.resume_filename or "resume")
