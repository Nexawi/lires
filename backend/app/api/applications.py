"""Resume upload, candidate evaluation/ranking, comparison and candidate data management
(FR-01, FR-02, FR-04..FR-07, FR-12; UC-01, UC-03, UC-04, UC-08)."""
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request, send_file
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import APPLICATION_STATUSES, Application, Candidate, JobPosting, SkillProfile, cut
from ..services.audit import audit
from ..services.benchmark import multi_level
from ..services.pipeline import claim, claim_many, submit
from ..services.reports import comparison_csv, download_headers, leaderboard_csv, upsert_report
from ..services.skills_catalog import canonicalize
from ..services.storage import delete_file, push_to_supabase, save_upload
from ..services.text_extraction import allowed_file, sniff_ok
from .common import ANY, MANAGERS, err, get_or_404, qfloat, qint, roles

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
                         expected_salary=pf.get("expected_salary"))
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
@roles(*ANY)
def upload():
    job = db.session.get(JobPosting, qint("job_id", 0, request.form))
    if job is None:
        return err("Select a valid job posting")
    if job.status == "closed":
        return err("This job posting is closed")
    files = request.files.getlist("files")
    if not files:
        return err("No files received")
    if len(files) > current_app.config["MAX_BATCH_FILES"]:
        return err(f"Batch limit is {current_app.config['MAX_BATCH_FILES']} files (FR-01)")
    created, rejected = create_applications(job, files, current_user.user_id)
    audit("resume.uploaded", "job", job.job_id, current_user.user_id, count=len(created), rejected=len(rejected))
    submit(claim_many(created))
    return jsonify(created=[a.to_dict(with_eval=False) for a in created], rejected=rejected), 201


@bp.get("/applications")
@roles(*ANY)
def leaderboard():
    q = Application.query.join(Candidate)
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
    q = q.order_by(*order)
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
    return jsonify(items=[x.to_dict() for x in page_items], total=total, page=page, per_page=per,
                   statuses=APPLICATION_STATUSES)


@bp.get("/applications/poll")
@roles(*ANY)
def poll():
    ids = [int(i) for i in (request.args.get("ids") or "").split(",") if i.strip().isdigit()][:200]  # noqa
    apps = Application.query.filter(Application.application_id.in_(ids)).all() if ids else []
    return jsonify(items=[{"application_id": x.application_id, "status": x.status, "stage_note": x.stage_note,
                           "suitability_score": x.suitability_score, "rank": x.rank, "error": x.error,
                           "candidate_name": x.candidate.name, "candidate_id": x.candidate_id,
                           "cost_to_ability_ratio": x.cost_to_ability_ratio, "engine": x.engine,
                           "processing_ms": x.processing_ms} for x in apps])


@bp.get("/applications/recent")
@roles(*ANY)
def recent():
    apps = Application.query.order_by(Application.submitted_at.desc()).limit(40).all()
    return jsonify(items=[x.to_dict(with_eval=False) for x in apps])


@bp.get("/applications/<int:aid>")
@roles(*ANY)
def get_application(aid):
    app = get_or_404(Application, aid)
    d = app.to_dict()
    d["candidate"] = app.candidate.to_dict(full=True)
    d["job"] = app.job.to_dict(stats=True)
    if app.suitability_score is not None:
        d["benchmark"] = multi_level(app, _bench())
    return jsonify(application=d)


@bp.patch("/applications/<int:aid>")
@roles(*ANY)
def update_application(aid):
    app = get_or_404(Application, aid)
    b = request.get_json(silent=True) or {}
    if "status" in b:
        if current_user.role not in MANAGERS:
            return err("Only HR Managers can change the hiring stage", 403)
        if b["status"] not in APPLICATION_STATUSES:
            return err("Invalid status")
        old = app.status
        app.status = b["status"]
        audit("application.status", "application", aid, current_user.user_id, old=old, new=app.status, commit=False)
    if "notes" in b:
        app.notes = str(b["notes"])[:4000]
        audit("application.notes", "application", aid, current_user.user_id, commit=False)
    db.session.commit()
    return jsonify(application=app.to_dict())


@bp.post("/applications/bulk-status")
@roles(*MANAGERS)
def bulk_status():
    b = request.get_json(silent=True) or {}
    if b.get("status") not in APPLICATION_STATUSES:
        return err("Invalid status")
    apps = Application.query.filter(Application.application_id.in_(b.get("ids") or [])).all()
    for x in apps:
        x.status = b["status"]
    db.session.commit()
    audit("application.bulk_status", "application", None, current_user.user_id,
          ids=[x.application_id for x in apps], status=b["status"])
    return jsonify(updated=len(apps))


@bp.post("/applications/<int:aid>/reevaluate")
@roles(*ANY)
def reevaluate(aid):
    app = get_or_404(Application, aid)
    if app.finalized:
        return err("Evaluation is finalized and immutable (NFR-08)", 409)
    if not claim(app, "Queued for re-evaluation"):
        return err("This application is already being processed", 409)
    audit("application.reevaluate", "application", aid, current_user.user_id)
    submit([aid])
    return jsonify(application=app.to_dict(with_eval=False))


@bp.post("/applications/<int:aid>/finalize")
@roles(*MANAGERS)
def finalize(aid):
    app = get_or_404(Application, aid)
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
    app = get_or_404(Application, aid)
    if app.finalized and current_user.role != "admin":
        return err("Finalized evaluations can only be removed by a System Admin", 403)
    job_id = app.job_id
    audit("application.deleted", "application", aid, current_user.user_id, commit=False)
    db.session.delete(app)
    db.session.commit()
    from ..services.scoring import rerank_job
    rerank_job(job_id)
    return jsonify(deleted=True)


@bp.get("/applications/export.csv")
@roles(*ANY)
def export_leaderboard():
    q = Application.query.filter(Application.suitability_score.isnot(None))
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
    apps = Application.query.filter(Application.application_id.in_(id_list)).all()
    apps.sort(key=lambda x: id_list.index(x.application_id))
    return apps


@bp.route("/compare", methods=["GET", "POST"])
@roles(*ANY)
def compare():
    apps = [a for a in _compare_apps() if a.suitability_score is not None]
    if len(apps) < 2:
        return err("Select at least two evaluated candidates to compare")
    svc = _bench()
    out = []
    for a in apps:
        d = a.to_dict()
        d["benchmark"] = multi_level(a, svc)
        out.append(d)
    best = max(apps, key=lambda a: a.suitability_score)
    cheapest = min((a for a in apps if a.cost_to_ability_ratio), key=lambda a: a.cost_to_ability_ratio, default=None)
    return jsonify(items=out, insights={
        "best_score": {"application_id": best.application_id, "name": best.candidate.name,
                       "score": best.suitability_score},
        "best_value": {"application_id": cheapest.application_id, "name": cheapest.candidate.name,
                       "car": cheapest.cost_to_ability_ratio} if cheapest else None,
        "same_job": len({a.job_id for a in apps}) == 1,
    })


@bp.get("/compare/export.csv")
@roles(*ANY)
def compare_export():
    apps = _compare_apps()
    audit("export.comparison_csv", None, None, current_user.user_id, ids=[a.application_id for a in apps])
    return Response(comparison_csv(apps), mimetype="text/csv",
                    headers=download_headers("LIRES_comparison.csv"))


# ---------------- Candidate profile verification & data rights ----------------
@bp.get("/candidates")
@roles(*ANY)
def list_candidates():
    q = Candidate.query
    if request.args.get("q"):
        like = f"%{request.args['q']}%"
        q = q.filter(db.or_(Candidate.name.ilike(like), Candidate.email.ilike(like)))
    rows = q.order_by(Candidate.created_at.desc()).limit(200).all()
    return jsonify(items=[{**c.to_dict(), "applications": [a.to_dict(with_candidate=False, with_eval=False)
                                                           for a in c.applications]} for c in rows])


@bp.get("/candidates/<int:cid>")
@roles(*ANY)
def get_candidate(cid):
    c = get_or_404(Candidate, cid)
    return jsonify(candidate={**c.to_dict(full=True),
                              "applications": [a.to_dict(with_candidate=False) for a in c.applications]})


@bp.put("/candidates/<int:cid>")
@roles(*ANY)
def update_candidate(cid):
    """HR verification of the LLM-parsed profile; edited skills are stored with source='manual'."""
    c = get_or_404(Candidate, cid)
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
                              "applications": [a.to_dict(with_candidate=False) for a in c.applications]})


@bp.delete("/candidates/<int:cid>")
@roles(*MANAGERS)
def erase_candidate(cid):
    """Right to erasure (NFR-09, PDPL/GDPR): removes file, profile, skills, applications and reports."""
    c = get_or_404(Candidate, cid)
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
@roles(*ANY)
def download_resume(cid):
    c = get_or_404(Candidate, cid)
    if not c.resume_path or c.resume_path.startswith("supabase://") or not Path(c.resume_path).exists():
        return err("Resume file not available", 404)
    audit("candidate.resume_download", "candidate", cid, current_user.user_id)
    return send_file(c.resume_path, as_attachment=True, download_name=c.resume_filename or "resume")
