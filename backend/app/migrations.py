"""Additive, idempotent schema upgrades for databases created by earlier LIRES versions (SQLite / Postgres).

v1.1 → added hold_status, storage_object.
v2   → multi-company platform: companies, candidate accounts, notifications, interviews. Existing single-company
       data is attached to an approved "LIRES Demo Company" so nothing is orphaned.
"""
from sqlalchemy import inspect, text

from .extensions import db

DEMO_COMPANY = "LIRES Demo Company"

COLUMNS = {
    "applications": {"hold_status": "VARCHAR(20)", "cv_version": "INTEGER"},
    "candidates": {
        "storage_object": "VARCHAR(400)", "user_id": "INTEGER REFERENCES users(user_id) ON DELETE CASCADE",
        "company_id": "INTEGER REFERENCES companies(company_id)", "cv_version": "INTEGER NOT NULL DEFAULT 0",
        "parse_cv_version": "INTEGER", "cv_uploaded_at": "TIMESTAMP", "parsed_at": "TIMESTAMP",
    },
    "users": {
        "company_id": "INTEGER REFERENCES companies(company_id)",
        "email_verified": "BOOLEAN NOT NULL DEFAULT FALSE", "phone": "VARCHAR(60)",
        "notify_email": "BOOLEAN NOT NULL DEFAULT TRUE",
    },
    "job_postings": {"company_id": "INTEGER REFERENCES companies(company_id)"},
    "audit_logs": {"company_id": "INTEGER REFERENCES companies(company_id) ON DELETE SET NULL"},
    "notifications": {"related_entity": "VARCHAR(40)", "related_id": "INTEGER"},
}


def migrate(app) -> None:
    insp = inspect(db.engine)
    added_v2 = False
    with db.engine.begin() as conn:
        for table, cols in COLUMNS.items():
            have = {c["name"] for c in insp.get_columns(table)}
            for col, ddl in cols.items():
                if col not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
                    added_v2 = added_v2 or col == "email_verified"
        if added_v2:  # accounts that existed before v2 were created by an admin: treat them as verified
            conn.execute(text("UPDATE users SET email_verified = TRUE"))
        if conn.dialect.name == "postgresql":
            # v1 supabase/schema.sql limited users.role to staff roles; v2 adds self-registered candidates
            conn.execute(text("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check"))
            conn.execute(text("ALTER TABLE users ADD CONSTRAINT users_role_check "
                              "CHECK (role IN ('admin','manager','recruiter','candidate'))"))
    _backfill_company()


def _backfill_company() -> None:
    from .models import AuditLog, Candidate, Company, JobPosting, User, utcnow
    orphan_jobs = JobPosting.query.filter(JobPosting.company_id.is_(None)).all()
    orphan_staff = User.query.filter(User.role.in_(("manager", "recruiter")), User.company_id.is_(None)).all()
    orphan_cands = Candidate.query.filter(Candidate.company_id.is_(None), Candidate.user_id.is_(None)).all()
    if not (orphan_jobs or orphan_staff or orphan_cands):
        return
    demo = Company.query.filter(db.func.lower(Company.name) == DEMO_COMPANY.lower()).first()
    if demo is None:
        demo = Company(name=DEMO_COMPANY, status="approved", approved_at=utcnow(),
                       description="Created automatically when upgrading from LIRES v1.")
        db.session.add(demo)
        db.session.flush()
    for row in (*orphan_jobs, *orphan_staff, *orphan_cands):
        row.company_id = demo.company_id
    AuditLog.query.filter(AuditLog.company_id.is_(None)).update({"company_id": demo.company_id},
                                                                synchronize_session=False)
    db.session.commit()
