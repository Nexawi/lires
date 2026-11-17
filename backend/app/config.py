"""LIRES configuration — every value can be overridden with an environment variable."""
import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{BASE_DIR / 'lires.db'}"
    # Supabase / Heroku style URLs use postgres:// which SQLAlchemy 2 rejects
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "lires-dev-secret-change-me-in-production-0123456789")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", SECRET_KEY)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_HOURS", "12")))

    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", BASE_DIR / "uploads"))
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_UPLOAD_MB", "200")) * 1024 * 1024
    MAX_FILE_MB = int(os.getenv("MAX_FILE_MB", "10"))
    MAX_BATCH_FILES = 50  # FR-01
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

    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*")
    CURRENCY = "BHD"


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    ASYNC_PROCESSING = False
    OLLAMA_URL = "http://127.0.0.1:9"  # unreachable → heuristic fallback
    OLLAMA_TIMEOUT = 1
