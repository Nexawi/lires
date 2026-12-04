from __future__ import annotations

from flask import current_app
from werkzeug.datastructures import FileStorage

from ..extensions import db
from ..models import Candidate, utcnow
from .storage import delete_file, push_to_supabase, save_upload
from .text_extraction import ExtractionError, allowed_file, extract_text, sniff_ok


def store_cv(cand: Candidate, file: FileStorage | None) -> str | None:
    cfg = current_app.config
    if file is None or not file.filename:
        return "Please attach your CV (PDF or DOCX)"
    if not allowed_file(file.filename, cfg["ALLOWED_EXTENSIONS"]):
        return "Unsupported format — only PDF and DOCX are accepted"
    path, original = save_upload(file, cfg)
    if path.stat().st_size / 1024 / 1024 > cfg["MAX_FILE_MB"]:
        delete_file(str(path))
        return f"File exceeds {cfg['MAX_FILE_MB']} MB limit"
    if not sniff_ok(path):
        delete_file(str(path))
        return "File content does not match its extension"
    try:
        text = extract_text(str(path))
    except ExtractionError as exc:
        delete_file(str(path))
        return str(exc)
    old_path, old_obj = cand.resume_path, cand.storage_object
    cand.resume_path, cand.resume_filename = str(path), original
    cand.storage_object = push_to_supabase(path, cfg)
    cand.resume_text = text
    cand.cv_version = (cand.cv_version or 0) + 1
    cand.cv_uploaded_at = utcnow()
    cand.parsed_data_json = {}
    cand.parse_cv_version = None
    cand.parsed_at = None
    for s in [s for s in cand.skills if s.source != "manual"]:
        cand.skills.remove(s)
    if old_path or old_obj:
        delete_file(old_path, old_obj)
    db.session.flush()
    return None
