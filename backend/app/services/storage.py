"""Resume file storage. Files are always written locally; when SUPABASE_URL + SUPABASE_SERVICE_KEY are
set, a copy is also pushed to the private Supabase Storage bucket and its object path is recorded on the
candidate (`storage_object`) so erasure can remove both copies (NFR-09)."""
import logging
import re
import secrets
from pathlib import Path

import requests
from flask import current_app

log = logging.getLogger("lires.storage")


def display_name(raw: str | None) -> str:
    """Keep the original (possibly Arabic) file name for display, minus any path or control characters."""
    name = Path((raw or "resume").replace("\\", "/")).name
    name = re.sub(r"[\x00-\x1f<>:\"|?*]", "", name).strip() or "resume"
    return name[:200]


def extension(raw: str | None) -> str:
    name = display_name(raw)
    return name.rsplit(".", 1)[1].lower() if "." in name else ""


def save_upload(file_storage, cfg) -> tuple[Path, str]:
    """Store as <random>.<ext>. The extension comes from the original name, so non-ASCII names such as
    'السيرة الذاتية.pdf' keep their type (werkzeug.secure_filename would reduce them to 'pdf')."""
    upload_dir = Path(cfg["UPLOAD_DIR"])
    upload_dir.mkdir(parents=True, exist_ok=True)
    original = display_name(file_storage.filename)
    ext = extension(original)
    path = upload_dir / f"{secrets.token_hex(12)}.{ext or 'bin'}"
    file_storage.save(path)
    return path, original


def _supabase(cfg):
    url, key = cfg.get("SUPABASE_URL"), cfg.get("SUPABASE_SERVICE_KEY")
    return (url, key) if url and key else (None, None)


def push_to_supabase(path: Path, cfg) -> str | None:
    url, key = _supabase(cfg)
    if not url:
        return None
    obj = f"{cfg['SUPABASE_BUCKET']}/{path.name}"
    ctype = "application/pdf" if path.suffix.lower() == ".pdf" else \
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    try:
        with open(path, "rb") as fh:
            r = requests.post(f"{url}/storage/v1/object/{obj}", data=fh,
                              headers={"Authorization": f"Bearer {key}", "Content-Type": ctype,
                                       "x-upsert": "true"}, timeout=20)
        r.raise_for_status()
        return f"supabase://{obj}"
    except Exception as exc:  # noqa: BLE001
        log.warning("Supabase storage upload failed: %s", exc.__class__.__name__)
        return None


def delete_file(path_str: str | None, storage_object: str | None = None):
    """Remove the local copy and, when present, the Supabase Storage copy."""
    if path_str and not path_str.startswith("supabase://"):
        try:
            Path(path_str).unlink(missing_ok=True)
        except OSError:
            pass
    obj = storage_object or (path_str if path_str and path_str.startswith("supabase://") else None)
    if obj:
        try:
            cfg = current_app.config
        except RuntimeError:
            return
        url, key = _supabase(cfg)
        if url:
            try:
                bucket, _, name = obj[len("supabase://"):].partition("/")
                requests.delete(f"{url}/storage/v1/object/{bucket}", json={"prefixes": [name]},
                                headers={"Authorization": f"Bearer {key}"}, timeout=15)
            except Exception as exc:  # noqa: BLE001
                log.warning("Supabase storage delete failed: %s", exc.__class__.__name__)
