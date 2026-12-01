"""LIRES configuration — every value can be overridden with an environment variable."""
import os
import secrets
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{BASE_DIR / 'lires.db'}"
    # Supabase / Heroku style URLs use postgres:// which SQLAlchemy 2 rejects; and SQLAlchemy 2.1 maps a bare
    # postgresql:// to psycopg 3, while requirements.txt installs psycopg2 — so name the driver explicitly.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg2://" + url[len(prefix):]
    return url


_PLACEHOLDERS = {"", "change-me", "change-me-to-a-long-random-string-at-least-32-chars"}


def _secret() -> str:
    """Never fall back to a key that is published in the repository (review finding I3).
    Use SECRET_KEY when it is a real value; otherwise create a random key once and keep it in SECRET_FILE."""
    env = os.getenv("SECRET_KEY", "").strip()
    if env not in _PLACEHOLDERS and len(env) >= 32:
        return env
    path = Path(os.getenv("SECRET_FILE", BASE_DIR / "instance" / "secret.key"))
    try:
        if path.exists() and len(path.read_text().strip()) >= 32:
            return path.read_text().strip()
        path.parent.mkdir(parents=True, exist_ok=True)
        key = secrets.token_urlsafe(48)
        path.write_text(key)
        try:
            path.chmod(0o600)
        except OSError:
            pass
        return key
    except OSError:
        return secrets.token_urlsafe(48)  # read-only FS: per-process key (tokens reset on restart)


class Config:
    SECRET_KEY = _secret()
    JWT_SECRET_KEY = SECRET_KEY
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_HOURS", "12")))

    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}
    if SQLALCHEMY_DATABASE_URI.startswith("sqlite"):
        # background workers + request threads write concurrently → wait for locks instead of failing
        SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "connect_args": {"timeout": 30}}

    UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", BASE_DIR / "uploads"))
    MAX_FILE_MB = int(os.getenv("MAX_FILE_MB", "10"))
    MAX_BATCH_FILES = 50  # FR-01
    # a full batch (50 × MAX_FILE_MB) plus multipart overhead must fit in one request
    MAX_CONTENT_LENGTH = (MAX_BATCH_FILES * MAX_FILE_MB + 20) * 1024 * 1024

    # Abuse protection for unauthenticated endpoints (per client IP, sliding window)
    RATE_LIMIT_APPLY = (10, 600)   # 10 portal submissions / 10 min
    RATE_LIMIT_LOGIN = (10, 300)   # 10 login attempts / 5 min per IP+email
    ALLOWED_EXTENSIONS = {"pdf", "docx"}

    # ---- LLM engine (Ollama) ----
    OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
    OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1:8b")
    OLLAMA_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "180"))
    LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.2"))
    # When Ollama is unreachable, fall back to the deterministic heuristic engine
    LLM_FALLBACK = _bool("LLM_FALLBACK", True)

    # ---- Market benchmarking (FR-08) ----
    RAPIDAPI_KEY = os.getenv("RAPIDAPI_KEY", "")
    RAPIDAPI_HOST = os.getenv("RAPIDAPI_HOST", "jsearch.p.rapidapi.com")
    BENCHMARK_CACHE_DAYS = int(os.getenv("BENCHMARK_CACHE_DAYS", "7"))
    USD_TO_BHD = float(os.getenv("USD_TO_BHD", "0.376"))

    # ---- Supabase (optional Storage for resume files) ----
    SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
    SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")
    SUPABASE_BUCKET = os.getenv("SUPABASE_BUCKET", "resumes")

    # Run the resume pipeline in a background worker pool (False = inline, used in tests)
    ASYNC_PROCESSING = _bool("ASYNC_PROCESSING", True)
    WORKERS = int(os.getenv("WORKERS", "2"))

    # ---- v2: accounts, email and notifications ----
    APP_BASE_URL = os.getenv("APP_BASE_URL", "http://localhost:5173").rstrip("/")  # links in emails
    # Quick sign-in panel on the login page; it only lists demo accounts that exist (created by `flask seed`)
    SHOW_DEMO_ACCOUNTS = _bool("SHOW_DEMO_ACCOUNTS", True)
    REQUIRE_EMAIL_VERIFICATION = _bool("REQUIRE_EMAIL_VERIFICATION", True)
    VERIFY_TTL_H = int(os.getenv("VERIFY_TTL_H", "72"))
    RESET_TTL_MIN = int(os.getenv("RESET_TTL_MIN", "60"))
    RATE_LIMIT_REGISTER = (5, 3600)  # 5 registrations / hour per IP
    RATE_LIMIT_FORGOT = (5, 900)     # 5 reset requests / 15 min per IP
    SMTP_HOST = os.getenv("SMTP_HOST", "")  # empty = no SMTP: emails are kept in the outbox as "logged"
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_TLS = _bool("SMTP_TLS", True)
    SMTP_TIMEOUT = int(os.getenv("SMTP_TIMEOUT", "10"))
    MAIL_FROM = os.getenv("MAIL_FROM", "LIRES <no-reply@lires.local>")
    MAIL_FROM_ADDRESS = MAIL_FROM.split("<")[-1].rstrip(">").strip()
    DISPLAY_TZ = os.getenv("DISPLAY_TZ", "Asia/Bahrain")  # time zone used in email text

    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")
    CURRENCY = "BHD"


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}
    ASYNC_PROCESSING = False
    OLLAMA_URL = "http://127.0.0.1:9"  # unreachable → heuristic fallback
    OLLAMA_TIMEOUT = 1
    SMTP_HOST = ""
