"""Inline CV responses for the in-app CV viewer (frontend redesign, Task 2)."""
from pathlib import Path

import pytest

from app.extensions import db
from app.models import Application, Candidate, JobPosting, User
from tests.conftest import build_app, teardown, token

RECRUITER = "h.aali@lires.bh"          # Gulf Tech
CANDIDATE = "candidate2@lires.bh"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


@pytest.fixture(scope="module")
def c(tmp_path_factory):
    client = build_app(tmp_path_factory.mktemp("cvinline"))
    yield client
    teardown(client)


def _company_candidate(c, own: bool = True) -> int:
    """A candidate with a CV file who applied to the recruiter's company (own) or only to another company."""
    with c.app.app_context():
        rec = User.query.filter_by(email=RECRUITER).one()
        q = Application.query.join(JobPosting).join(Candidate).filter(Candidate.resume_path.isnot(None))
        q = q.filter(JobPosting.company_id == rec.company_id) if own else q.filter(JobPosting.company_id != rec.company_id)
        for app in q:
            if own or all(a.job.company_id != rec.company_id for a in app.candidate.applications):
                if Path(app.candidate.resume_path).exists():
                    return app.candidate_id
    raise AssertionError("no suitable seeded candidate")


def test_candidate_cv_inline_pdf(c):
    r = c.get("/api/me/cv?inline=1", headers=token(c, CANDIDATE))
    assert r.status_code == 200
    assert r.headers["Content-Disposition"].startswith("inline")
    assert r.headers["Content-Type"].startswith("application/pdf")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["Cache-Control"] == "no-store"  # a browser cache does not key on Authorization (shared PC)


def test_cv_default_still_attachment(c):
    r = c.get("/api/me/cv", headers=token(c, CANDIDATE))
    assert r.status_code == 200
    assert r.headers["Content-Disposition"].startswith("attachment")


def test_staff_resume_inline_docx(c, tmp_path):
    import docx
    cid = _company_candidate(c)
    path = tmp_path / "cv.docx"
    d = docx.Document()
    d.add_paragraph("Inline DOCX test")
    d.save(path)
    with c.app.app_context():
        cand = db.session.get(Candidate, cid)
        cand.resume_path, cand.resume_filename = str(path), "cv.docx"
        db.session.commit()
    r = c.get(f"/api/candidates/{cid}/resume?inline=1", headers=token(c, RECRUITER))
    assert r.status_code == 200
    assert r.headers["Content-Disposition"].startswith("inline")
    assert r.headers["Content-Type"].startswith(DOCX_MIME)


def test_other_company_resume_inline_forbidden(c):
    cid = _company_candidate(c, own=False)
    h = token(c, RECRUITER)
    plain = c.get(f"/api/candidates/{cid}/resume", headers=h).status_code
    inline = c.get(f"/api/candidates/{cid}/resume?inline=1", headers=h).status_code
    assert plain in (403, 404)
    assert inline == plain


def test_inline_missing_file_404(c):
    cid = _company_candidate(c)
    with c.app.app_context():
        cand = db.session.get(Candidate, cid)
        cand.resume_path = str(Path(cand.resume_path).with_name("gone.pdf"))
        db.session.commit()
    r = c.get(f"/api/candidates/{cid}/resume?inline=1", headers=token(c, RECRUITER))
    assert r.status_code == 404
