"""Raw text extraction from PDF (pdfplumber) and DOCX (python-docx) resumes — Report §4.6.1."""
import re
from pathlib import Path


class ExtractionError(Exception):
    pass


def extract_text(path: str | Path) -> str:
    path = Path(path)
    ext = path.suffix.lower().lstrip(".")
    try:
        if ext == "pdf":
            text = _pdf(path)
        elif ext == "docx":
            text = _docx(path)
        else:
            raise ExtractionError(f"Unsupported file type: .{ext}")
    except ExtractionError:
        raise
    except Exception as exc:  # corrupted / encrypted files
        raise ExtractionError(f"Could not read {path.name}: {exc.__class__.__name__}") from exc

    text = _clean(text)
    if len(text) < 40:
        raise ExtractionError(
            f"{path.name} contains no extractable text (scanned image PDFs are not supported)."
        )
    return text


def _pdf(path: Path) -> str:
    import pdfplumber

    parts = []
    with pdfplumber.open(str(path)) as pdf:
        for page in pdf.pages[:15]:
            parts.append(page.extract_text() or "")
    return "\n".join(parts)


def _docx(path: Path) -> str:
    import docx

    d = docx.Document(str(path))
    parts = [p.text for p in d.paragraphs]
    for table in d.tables:
        for row in table.rows:
            parts.append(" | ".join(c.text for c in row.cells))
    return "\n".join(parts)


def _clean(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"\(cid:\d+\)", "•", text)  # unmapped glyphs (usually bullets) from pdfplumber
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def allowed_file(filename: str, allowed: set[str]) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


def sniff_ok(path: Path) -> bool:
    """Magic-byte check so renamed files are rejected (input validation, Report §5.2.8)."""
    with open(path, "rb") as fh:
        head = fh.read(5)
    ext = path.suffix.lower()
    if ext == ".pdf":
        return head.startswith(b"%PDF")
    if ext == ".docx":
        return head.startswith(b"PK")
    return False
