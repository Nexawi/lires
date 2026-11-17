"""Resume file storage. Files are always written locally; when SUPABASE_URL + SUPABASE_SERVICE_KEY are
set, a copy is pushed to Supabase Storage (the S3-compatible bucket from Report §4.6.1) and only the
object path is kept in the database."""
import logging
import secrets
from pathlib import Path

import requests
from werkzeug.utils import secure_filename

log = logging.getLogger("lires.storage")


def save_upload(file_storage, cfg) -> tuple[Path, str]:
    upload_dir = Path(cfg["UPLOAD_DIR"])
    upload_dir.mkdir(parents=True, exist_ok=True)
    original = secure_filename(file_storage.filename or "resume")
    stored = f"{secrets.token_hex(8)}_{original}"
    path = upload_dir / stored
    file_storage.save(path)
    return path, original


def push_to_supabase(path: Path, cfg) -> str | None:
    url, key = cfg.get("SUPABASE_URL"), cfg.get("SUPABASE_SERVICE_KEY")
    if not (url and key):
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
        log.warning("Supabase storage upload failed: %s", exc)
        return None


def delete_file(path_str: str | None):
    if path_str and not path_str.startswith("supabase://"):
        try:
            Path(path_str).unlink(missing_ok=True)
        except OSError:
            pass
