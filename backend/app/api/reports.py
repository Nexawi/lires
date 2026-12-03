"""Evaluation reports (FR-09, UC-05) and their export (FR-12, UC-08)."""
from flask import Blueprint, Response, jsonify, request
from flask_jwt_extended import current_user

from ..models import Application, Candidate, EvaluationReport
from ..services.audit import audit
from ..services.loading import report_row_options
from ..services.reports import download_headers, render_report_pdf, report_csv, upsert_report
from .common import STAFF, err, get_scoped_or_404, qint, roles, scope_company

bp = Blueprint("reports", __name__)


@bp.get("/reports")
@roles(*STAFF)
def list_reports():
    q = scope_company(EvaluationReport.query, EvaluationReport).join(Application).join(Candidate)
    if request.args.get("job_id"):
        q = q.filter(Application.job_id == qint("job_id"))
    if request.args.get("q"):
        q = q.filter(Candidate.name.ilike(f"%{request.args['q']}%"))
    reps = q.order_by(Application.suitability_score.desc()).options(*report_row_options()).all()
    return jsonify(items=[{
        "report_id": r.report_id, "application_id": r.application_id,
        "candidate_name": r.application.candidate.name, "candidate_initials": r.application.candidate.initials,
        "current_title": r.application.candidate.current_title,
        "job_title": r.application.job.title, "job_code": r.application.job.code,
        "suitability_score": r.application.suitability_score, "rank": r.application.rank,
        "cost_to_ability_ratio": r.application.cost_to_ability_ratio,
        "verdict": (r.report_json.get("recommendation") or {}).get("verdict"),
        "tier": (r.report_json.get("scores") or {}).get("tier"),
        "finalized": r.application.finalized, "status": r.application.status,
        "generated_at": r.generated_at.isoformat() + "Z", "content_hash": r.content_hash,
    } for r in reps])


@bp.get("/reports/<int:rid>")
@roles(*STAFF)
def get_report(rid):
    return jsonify(report=get_scoped_or_404(EvaluationReport, rid).to_dict())


@bp.post("/applications/<int:aid>/report")
@roles(*STAFF)
def generate(aid):
    app = get_scoped_or_404(Application, aid)
    if app.suitability_score is None:
        return err("Candidate has not been evaluated yet")
    if app.finalized and app.report:
        return jsonify(report=app.report.to_dict(), immutable=True)
    rep = upsert_report(app, current_user.user_id)
    audit("report.generated", "report", rep.report_id, current_user.user_id, application_id=aid)
    return jsonify(report=rep.to_dict()), 201


@bp.get("/reports/<int:rid>/pdf")
@roles(*STAFF)
def pdf(rid):
    rep = get_scoped_or_404(EvaluationReport, rid)
    audit("export.report_pdf", "report", rid, current_user.user_id)
    fname = f"LIRES_Report_{rep.application.candidate.name.replace(' ', '_')}_{rep.application.job.code}.pdf"
    return Response(render_report_pdf(rep), mimetype="application/pdf", headers=download_headers(fname))


@bp.get("/reports/<int:rid>/csv")
@roles(*STAFF)
def csv_export(rid):
    rep = get_scoped_or_404(EvaluationReport, rid)
    audit("export.report_csv", "report", rid, current_user.user_id)
    return Response(report_csv(rep), mimetype="text/csv",
                    headers=download_headers(f"LIRES_Report_{rid}.csv"))


@bp.get("/reports/<int:rid>/json")
@roles(*STAFF)
def json_export(rid):
    rep = get_scoped_or_404(EvaluationReport, rid)
    audit("export.report_json", "report", rid, current_user.user_id)
    import json
    return Response(json.dumps(rep.to_dict(), indent=2, default=str), mimetype="application/json",
                    headers=download_headers(f"LIRES_Report_{rid}.json"))

