"""SQLAlchemy models — maps the LIRES ERD (Report §4.2, Table 8) plus audit/settings tables.

User 1─* JobPosting, Candidate 1─* Application *─1 JobPosting, Application 1─1 EvaluationReport,
Candidate 1─* SkillProfile, SkillProfile ─ MarketBenchmark (by skill + job title).
"""
import secrets
from datetime import datetime, timezone

from sqlalchemy.dialects.postgresql import JSONB
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db

JSONType = db.JSON().with_variant(JSONB(), "postgresql")


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def cut(value, length):
    """Truncate free text to a column's size so Postgres never raises DataError (SQLite silently ignores sizes)."""
    if value is None:
        return None
    value = str(value).strip()
    return value[:length] if value else None


def iso(dt):
    return dt.isoformat() + "Z" if dt else None


ROLES = ("admin", "manager", "recruiter", "candidate")
STAFF_ROLES = ("manager", "recruiter")
COMPANY_STATUSES = ("pending", "approved", "suspended")


class Company(db.Model):
    """A hiring organisation on the platform (v2 multi-company tenancy)."""
    __tablename__ = "companies"
    company_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False, unique=True)
    industry = db.Column(db.String(120))
    website = db.Column(db.String(255))
    location = db.Column(db.String(120))
    size = db.Column(db.String(40))
    description = db.Column(db.Text)
    logo_url = db.Column(db.String(400))
    status = db.Column(db.String(20), nullable=False, default="pending")
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    approved_at = db.Column(db.DateTime)
    approved_by = db.Column(db.Integer, db.ForeignKey("users.user_id", use_alter=True, name="fk_company_approver"))

    def brief(self):
        return {"company_id": self.company_id, "name": self.name, "status": self.status}

    def to_dict(self):
        return {**self.brief(), "industry": self.industry, "website": self.website, "location": self.location,
                "size": self.size, "description": self.description, "logo_url": self.logo_url,
                "created_at": iso(self.created_at), "approved_at": iso(self.approved_at)}


class User(db.Model):
    __tablename__ = "users"
    user_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(160), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="recruiter")
    title = db.Column(db.String(120))
    department = db.Column(db.String(120))
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    last_login = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    company_id = db.Column(db.Integer, db.ForeignKey("companies.company_id"), index=True)
    email_verified = db.Column(db.Boolean, default=False, nullable=False)
    phone = db.Column(db.String(60))
    notify_email = db.Column(db.Boolean, default=True, nullable=False)

    company = db.relationship("Company", foreign_keys=[company_id])

    @property
    def is_staff(self) -> bool:
        return self.role in STAFF_ROLES

    def set_password(self, raw: str):
        self.password_hash = generate_password_hash(raw)

    def check_password(self, raw: str) -> bool:
        return check_password_hash(self.password_hash, raw)

    def to_dict(self):
        return {
            "user_id": self.user_id, "name": self.name, "email": self.email, "role": self.role,
            "title": self.title, "department": self.department, "is_active": self.is_active,
            "last_login": iso(self.last_login), "created_at": iso(self.created_at),
            "company_id": self.company_id, "company": self.company.brief() if self.company else None,
            "email_verified": self.email_verified, "phone": self.phone, "notify_email": self.notify_email,
        }


class JobPosting(db.Model):
    __tablename__ = "job_postings"
    job_id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(40), unique=True, nullable=False)
    title = db.Column(db.String(160), nullable=False)
    department = db.Column(db.String(120))
    location = db.Column(db.String(120), default="Manama, Bahrain")
    employment_type = db.Column(db.String(40), default="Full-time")
    description = db.Column(db.Text, default="")
    requirements = db.Column(db.Text, default="")
    # [{"name": str, "weight": int, "keywords": [str], "description": str}]
    criteria_json = db.Column(JSONType, nullable=False, default=list)
    min_experience = db.Column(db.Float, default=0)
    education_level = db.Column(db.String(40), default="bachelor")
    salary_min = db.Column(db.Float)
    salary_max = db.Column(db.Float)
    threshold = db.Column(db.Float, default=75.0)  # recommendation cut-off
    status = db.Column(db.String(20), default="open")  # draft | open | closed
    rubric_locked = db.Column(db.Boolean, default=False)
    created_by = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)
    company_id = db.Column(db.Integer, db.ForeignKey("companies.company_id"), index=True)

    creator = db.relationship("User")
    company = db.relationship("Company")
    applications = db.relationship("Application", back_populates="job", cascade="all, delete-orphan")

    def to_dict(self, stats: bool = True):
        d = {
            "job_id": self.job_id, "code": self.code, "title": self.title, "department": self.department,
            "location": self.location, "employment_type": self.employment_type,
            "description": self.description, "requirements": self.requirements,
            "criteria": self.criteria_json or [], "min_experience": self.min_experience,
            "education_level": self.education_level, "salary_min": self.salary_min,
            "salary_max": self.salary_max, "threshold": self.threshold, "status": self.status,
            "rubric_locked": self.rubric_locked, "created_by": self.created_by,
            "created_by_name": self.creator.name if self.creator else None,
            "created_at": iso(self.created_at), "updated_at": iso(self.updated_at),
            "company_id": self.company_id, "company_name": self.company.name if self.company else None,
        }
        if stats:
            apps = [a for a in self.applications if a.status != "withdrawn"]
            scored = [a.suitability_score for a in apps if a.suitability_score is not None]
            d["applicant_count"] = len(apps)
            d["evaluated_count"] = len(scored)
            d["recommended_count"] = sum(1 for s in scored if s >= (self.threshold or 75))
            d["avg_score"] = round(sum(scored) / len(scored), 1) if scored else None
            d["top_score"] = round(max(scored), 1) if scored else None
            from .services.pool import pool_stats, range_counts
            d["pool"] = pool_stats(scored)
            d["in_range_count"], d["above_range_count"] = range_counts(scored, d["pool"])
        return d


class Candidate(db.Model):
    __tablename__ = "candidates"
    candidate_id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False, default="Unknown Candidate")
    email = db.Column(db.String(160), index=True)
    phone = db.Column(db.String(60))
    location = db.Column(db.String(120))
    current_title = db.Column(db.String(160))
    years_experience = db.Column(db.Float)
    education = db.Column(db.String(200))
    expected_salary = db.Column(db.Float)  # BHD / month
    resume_path = db.Column(db.String(400))
    resume_filename = db.Column(db.String(255))
    storage_object = db.Column(db.String(400))  # supabase://bucket/object when Supabase Storage is enabled
    resume_text = db.Column(db.Text)
    parsed_data_json = db.Column(JSONType, default=dict)
    verified = db.Column(db.Boolean, default=False)  # HR verified parsed profile
    consent = db.Column(db.Boolean, default=True)  # PDPL / GDPR consent
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    # v2: a registered candidate owns exactly one profile (user_id); a CV uploaded by a company's recruiter
    # is a company-private record (company_id). Exactly one of the two is set.
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="CASCADE"), unique=True)
    company_id = db.Column(db.Integer, db.ForeignKey("companies.company_id"), index=True)
    cv_version = db.Column(db.Integer, default=0, nullable=False)
    parse_cv_version = db.Column(db.Integer)  # CV version the parsed profile was produced from (None = unparsed)
    cv_uploaded_at = db.Column(db.DateTime)
    parsed_at = db.Column(db.DateTime)

    user = db.relationship("User")
    skills = db.relationship("SkillProfile", back_populates="candidate", cascade="all, delete-orphan")
    applications = db.relationship("Application", back_populates="candidate", cascade="all, delete-orphan")

    @property
    def initials(self):
        parts = [p for p in (self.name or "").replace("-", " ").split() if p[:1].isalpha()]
        return "".join(p[0] for p in parts[:2]).upper() or "?"

    def to_dict(self, full: bool = False):
        d = {
            "candidate_id": self.candidate_id, "name": self.name, "email": self.email, "phone": self.phone,
            "location": self.location, "current_title": self.current_title,
            "years_experience": self.years_experience, "education": self.education,
            "expected_salary": self.expected_salary, "resume_filename": self.resume_filename,
            "file_type": (self.resume_filename or "").rsplit(".", 1)[-1].upper() if self.resume_filename else None,
            "verified": self.verified, "consent": self.consent, "initials": self.initials,
            "created_at": iso(self.created_at), "registered": self.user_id is not None,
            "cv_version": self.cv_version,
            "skills": [s.to_dict() for s in sorted(self.skills, key=lambda s: -(s.proficiency_level or 0))],
        }
        if full:
            d["parsed_data"] = self.parsed_data_json or {}
            d["resume_text"] = self.resume_text or ""
        return d


def new_tracking_code() -> str:
    return "LRS-" + secrets.token_hex(5).upper()  # 40 bits — collisions negligible at any realistic volume


# Stages set by humans; the pipeline must never overwrite them (review finding C1)
HUMAN_STAGES = ("shortlisted", "interview", "hold", "rejected", "hired", "withdrawn")

APPLICATION_STATUSES = (
    "received", "processing", "evaluated", "shortlisted", "interview", "hold", "rejected", "hired", "failed",
    "withdrawn",
)


class Application(db.Model):
    __tablename__ = "applications"
    application_id = db.Column(db.Integer, primary_key=True)
    candidate_id = db.Column(db.Integer, db.ForeignKey("candidates.candidate_id", ondelete="CASCADE"), nullable=False)
    job_id = db.Column(db.Integer, db.ForeignKey("job_postings.job_id", ondelete="CASCADE"), nullable=False)
    suitability_score = db.Column(db.Float)
    cost_to_ability_ratio = db.Column(db.Float)
    salary_used = db.Column(db.Float)
    salary_source = db.Column(db.String(20))  # resume | market
    rank = db.Column(db.Integer)
    status = db.Column(db.String(20), default="received", nullable=False)
    # human hiring stage parked while the pipeline re-evaluates, restored afterwards (never lose a decision)
    hold_status = db.Column(db.String(20))
    stage_note = db.Column(db.String(255))
    evaluation_json = db.Column(JSONType, default=dict)
    engine = db.Column(db.String(60))
    processing_ms = db.Column(db.Integer)
    error = db.Column(db.Text)
    notes = db.Column(db.Text)
    finalized = db.Column(db.Boolean, default=False)  # NFR-08 immutability
    source = db.Column(db.String(20), default="recruiter")  # recruiter | portal
    tracking_code = db.Column(db.String(20), unique=True, default=lambda: new_tracking_code())
    uploaded_by = db.Column(db.Integer, db.ForeignKey("users.user_id"))
    submitted_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    evaluated_at = db.Column(db.DateTime)
    cv_version = db.Column(db.Integer)  # candidate CV version this score was computed from

    __table_args__ = (db.UniqueConstraint("candidate_id", "job_id", name="uq_candidate_job"),)

    candidate = db.relationship("Candidate", back_populates="applications")
    job = db.relationship("JobPosting", back_populates="applications")
    report = db.relationship("EvaluationReport", back_populates="application", uselist=False,
                             cascade="all, delete-orphan")
    uploader = db.relationship("User")
    events = db.relationship("ApplicationEvent", back_populates="application", cascade="all, delete-orphan",
                             order_by="ApplicationEvent.event_id")
    interviews = db.relationship("Interview", back_populates="application", cascade="all, delete-orphan",
                                 order_by="Interview.interview_id")

    def to_dict(self, with_candidate: bool = True, with_eval: bool = True):
        d = {
            "application_id": self.application_id, "candidate_id": self.candidate_id, "job_id": self.job_id,
            "job_title": self.job.title if self.job else None, "job_code": self.job.code if self.job else None,
            "suitability_score": self.suitability_score, "cost_to_ability_ratio": self.cost_to_ability_ratio,
            "salary_used": self.salary_used, "salary_source": self.salary_source, "rank": self.rank,
            "status": self.status, "stage_note": self.stage_note, "engine": self.engine,
            "processing_ms": self.processing_ms, "error": self.error, "notes": self.notes,
            "finalized": self.finalized, "source": self.source, "tracking_code": self.tracking_code,
            "uploaded_by_name": self.uploader.name if self.uploader else None,
            "submitted_at": iso(self.submitted_at), "evaluated_at": iso(self.evaluated_at),
            "has_report": self.report is not None,
            "report_id": self.report.report_id if self.report else None,
            "cv_version": self.cv_version, "company_id": self.job.company_id if self.job else None,
        }
        if with_eval:
            d["evaluation"] = self.evaluation_json or {}
        if with_candidate and self.candidate:
            d["candidate"] = self.candidate.to_dict()
        return d


class EvaluationReport(db.Model):
    __tablename__ = "evaluation_reports"
    report_id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey("applications.application_id", ondelete="CASCADE"),
                               unique=True, nullable=False)
    report_json = db.Column(JSONType, nullable=False, default=dict)
    content_hash = db.Column(db.String(64))
    generated_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    generated_by = db.Column(db.Integer, db.ForeignKey("users.user_id"))

    application = db.relationship("Application", back_populates="report")
    author = db.relationship("User")

    @staticmethod
    def compute_hash(data: dict) -> str:
        import hashlib
        import json
        return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()

    def verify_hash(self) -> bool:
        """NFR-08: detect tampering with a stored (especially finalized) report."""
        return bool(self.content_hash) and self.compute_hash(self.report_json or {}) == self.content_hash

    def to_dict(self):
        app = self.application
        return {
            "report_id": self.report_id, "application_id": self.application_id,
            "report": self.report_json or {}, "content_hash": self.content_hash,
            "integrity_ok": self.verify_hash(),
            "generated_at": iso(self.generated_at), "generated_by": self.generated_by,
            "generated_by_name": self.author.name if self.author else "LIRES Pipeline",
            "finalized": app.finalized if app else False,
            "application": app.to_dict(with_eval=True) if app else None,
        }


class SkillProfile(db.Model):
    __tablename__ = "skill_profiles"
    skill_id = db.Column(db.Integer, primary_key=True)
    candidate_id = db.Column(db.Integer, db.ForeignKey("candidates.candidate_id", ondelete="CASCADE"), nullable=False)
    skill_name = db.Column(db.String(120), nullable=False)
    proficiency_level = db.Column(db.Float, default=50)  # 0–100
    years = db.Column(db.Float)
    source = db.Column(db.String(30), default="llm")  # llm | heuristic | manual

    candidate = db.relationship("Candidate", back_populates="skills")

    def to_dict(self):
        return {"skill_id": self.skill_id, "skill_name": self.skill_name,
                "proficiency_level": self.proficiency_level, "years": self.years, "source": self.source}


class MarketBenchmark(db.Model):
    __tablename__ = "market_benchmarks"
    benchmark_id = db.Column(db.Integer, primary_key=True)
    job_title = db.Column(db.String(160), nullable=False, index=True)
    skill_name = db.Column(db.String(120), index=True)  # NULL = role-level salary row
    market_avg_score = db.Column(db.Float)
    avg_salary = db.Column(db.Float)  # BHD / month
    p25_salary = db.Column(db.Float)
    p75_salary = db.Column(db.Float)
    prevalence = db.Column(db.Float)  # share of market profiles holding the skill (0–1)
    source_api = db.Column(db.String(80), default="LIRES GCC Reference Dataset")
    fetched_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    def to_dict(self):
        return {
            "benchmark_id": self.benchmark_id, "job_title": self.job_title, "skill_name": self.skill_name,
            "market_avg_score": self.market_avg_score, "avg_salary": self.avg_salary,
            "p25_salary": self.p25_salary, "p75_salary": self.p75_salary, "prevalence": self.prevalence,
            "source_api": self.source_api, "fetched_at": iso(self.fetched_at),
        }


class AuditLog(db.Model):
    __tablename__ = "audit_logs"
    audit_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="SET NULL"))
    action = db.Column(db.String(60), nullable=False)
    entity = db.Column(db.String(40))
    entity_id = db.Column(db.Integer)
    details = db.Column(JSONType, default=dict)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)
    company_id = db.Column(db.Integer, db.ForeignKey("companies.company_id", ondelete="SET NULL"), index=True)

    user = db.relationship("User")

    def to_dict(self):
        return {"audit_id": self.audit_id, "user_id": self.user_id, "company_id": self.company_id,
                "user_name": self.user.name if self.user else "System", "action": self.action,
                "entity": self.entity, "entity_id": self.entity_id, "details": self.details or {},
                "created_at": iso(self.created_at)}


class SystemSetting(db.Model):
    __tablename__ = "system_settings"
    key = db.Column(db.String(60), primary_key=True)
    value = db.Column(JSONType)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)


class ApplicationEvent(db.Model):
    """Timeline of an application's stages, shown to the candidate (v2)."""
    __tablename__ = "application_events"
    event_id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey("applications.application_id", ondelete="CASCADE"),
                               nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False)
    label = db.Column(db.String(120))
    actor_user_id = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)

    application = db.relationship("Application", back_populates="events")

    def to_dict(self):
        return {"status": self.status, "label": self.label, "at": iso(self.created_at)}


class Notification(db.Model):
    __tablename__ = "notifications"
    notification_id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    type = db.Column(db.String(40), nullable=False)
    title = db.Column(db.String(200), nullable=False)
    body = db.Column(db.Text)
    link = db.Column(db.String(255))
    read_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)
    # what the notification is about — lets erasure remove every mention of a candidate (PDPL)
    related_entity = db.Column(db.String(40))
    related_id = db.Column(db.Integer)

    def to_dict(self):
        return {"notification_id": self.notification_id, "type": self.type, "title": self.title,
                "body": self.body, "link": self.link, "read": self.read_at is not None,
                "created_at": iso(self.created_at)}


EMAIL_STATUSES = ("queued", "sent", "failed", "logged")


class EmailOutbox(db.Model):
    """Every email LIRES sends (or would send without SMTP) — the demo's proof of delivery."""
    __tablename__ = "email_outbox"
    email_id = db.Column(db.Integer, primary_key=True)
    to_email = db.Column(db.String(160), nullable=False, index=True)
    to_user_id = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="SET NULL"))
    subject = db.Column(db.String(255), nullable=False)
    body_text = db.Column(db.Text, nullable=False)
    body_html = db.Column(db.Text)
    ics = db.Column(db.Text)
    status = db.Column(db.String(20), nullable=False, default="queued")
    error = db.Column(db.String(200))
    related_entity = db.Column(db.String(40))
    related_id = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False, index=True)
    sent_at = db.Column(db.DateTime)

    def to_dict(self):
        return {"email_id": self.email_id, "to_email": self.to_email, "subject": self.subject,
                "body_text": self.body_text, "has_ics": bool(self.ics), "status": self.status,
                "error": self.error, "related_entity": self.related_entity, "related_id": self.related_id,
                "created_at": iso(self.created_at), "sent_at": iso(self.sent_at)}


INTERVIEW_MODES = ("onsite", "online", "phone")
INTERVIEW_STATUSES = ("scheduled", "confirmed", "reschedule_requested", "cancelled", "completed")
ACTIVE_INTERVIEW = ("scheduled", "confirmed", "reschedule_requested")


class Interview(db.Model):
    __tablename__ = "interviews"
    interview_id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey("applications.application_id", ondelete="CASCADE"),
                               nullable=False, index=True)
    scheduled_at = db.Column(db.DateTime, nullable=False)  # naive UTC
    duration_min = db.Column(db.Integer, default=45, nullable=False)
    mode = db.Column(db.String(20), nullable=False, default="onsite")
    location = db.Column(db.String(255))
    meeting_link = db.Column(db.String(400))
    interviewers = db.Column(db.String(255))
    notes_to_candidate = db.Column(db.Text)
    status = db.Column(db.String(30), nullable=False, default="scheduled")
    candidate_response = db.Column(db.Text)
    sequence = db.Column(db.Integer, default=0, nullable=False)  # iCalendar SEQUENCE for updates
    created_by = db.Column(db.Integer, db.ForeignKey("users.user_id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    application = db.relationship("Application", back_populates="interviews")

    def to_dict(self, staff: bool = True):
        d = {"interview_id": self.interview_id, "application_id": self.application_id,
             "scheduled_at": iso(self.scheduled_at), "duration_min": self.duration_min, "mode": self.mode,
             "location": self.location, "meeting_link": self.meeting_link, "interviewers": self.interviewers,
             "notes_to_candidate": self.notes_to_candidate, "status": self.status,
             "candidate_response": self.candidate_response, "updated_at": iso(self.updated_at)}
        if staff and self.application:
            d["candidate_name"] = self.application.candidate.name
            d["candidate_registered"] = self.application.candidate.user_id is not None
            d["job_title"] = self.application.job.title
            d["job_code"] = self.application.job.code
        return d
