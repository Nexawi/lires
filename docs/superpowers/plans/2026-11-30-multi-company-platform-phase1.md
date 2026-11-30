# LIRES v2 Phase 1 — Multi-company Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn LIRES from a single-organisation HR tool into a platform with one login for candidates and companies. A candidate's CV is stored at registration and sent to the AI only when they apply. Companies see the scores and the ranking of their own applicants, get notified, and schedule interviews. Each company's data is isolated from every other company's.

**Architecture:** Every company-owned row carries a `company_id`, and staff endpoints filter through one helper (`scope_company(query, model)`), so a missing filter is caught by the parametrised isolation test. Candidates own one `Candidate` row linked to their `User`. The existing pipeline is reused unchanged, except that it parses once per CV version. Notifications are written synchronously to the DB, and email is sent through the existing background executor via an SMTP-or-outbox mailer.

**Tech Stack:** Flask 3, Flask-SQLAlchemy, Flask-JWT-Extended, itsdangerous (ships with Flask), smtplib, pdfplumber/python-docx, pytest + pytest-cov; React 18 + TypeScript + Vite + Tailwind + react-router 6 + Recharts.

**Spec:** `docs/superpowers/specs/2026-11-30-multi-company-platform-design.md` (Phase 1 = §5.1–5.12; §5.13–5.14 are NOT built).

## Global Constraints

- Scoring, CAR, ranking (`scoring.rerank_job`: score desc, ties by lower CAR, then submitted_at), finalize/hash, report contents: **unchanged**.
- The LLM (`LLMEngine.parse_resume` / `evaluate`) runs only inside `pipeline.process_application`, which is reached only through apply, rescore, re-evaluate, recruiter upload or restart recovery. Registration and `POST /me/cv` never call it.
- Roles: `admin` (platform, `company_id` NULL, no HR data), `manager`, `recruiter` (company staff, `company_id` required), `candidate` (`company_id` NULL).
- Cross-company access to an object by id → **404**. Lists → only own company.
- Candidate views never contain: `rank`, `cost_to_ability_ratio`, `salary_used`, `salary_source`, `recommendation`, `notes`, `interview_questions`, `benchmark`, `stage_note` internals, other candidates.
- Candidates edit only `name`, `phone`, `location`, `expected_salary` (150–20,000 BHD), `notify_email`. Parsed fields are read-only; changes come from re-uploading the CV.
- `DELETE /me` erases everything, including finalized applications (erasure wins). The audit log keeps action, candidate_id, count and content hashes only.
- Email sending never raises into a request; an unconfigured SMTP → outbox status `logged`.
- Passwords ≥ 8 chars; emails compared lower-case; seeded password `Lires@2026`.
- Existing behaviour kept for company-uploaded CVs (`candidates.company_id`), including HR verification and same-company dedupe.
- Backend tests run with `cd backend && pytest -q`; frontend with `cd frontend && npm run build`.

## Review Focus

1. A candidate replaces their CV while one of their applications is mid-pipeline: the run must finish on the text it started with and record the `cv_version` it used, and must not crash or mix versions. → test in Task 5.
2. The SMTP server is down or slow: register, apply, stage change and interview requests still return 2xx quickly, and the outbox row ends `failed` with a short error. → test in Task 4.
3. A company is suspended while its staff hold valid JWTs: their next API call gets 403 "company suspended", and the company's jobs disappear from `/public/jobs` and `/me/jobs`. → test in Task 2.
4. An interview time is sent without a timezone offset (`2026-12-05T10:00`): rejected with 400 (no silent UTC guess). With an offset, it's stored as UTC and returned with `Z`. → test in Task 7.
5. Registering with an email that differs only in case from an existing staff or candidate account: 409, and no half-created company, user or file is left behind. → test in Task 3.

---

## File Structure

Backend (`backend/app/`):
- `models.py` — modify: new models `Company`, `Notification`, `EmailOutbox`, `Interview`, `ApplicationEvent`; new columns; `ROLES`, `STAFF_ROLES`, `APPLICATION_STATUSES`/`HUMAN_STAGES` gain `withdrawn`.
- `migrations.py` — create: `migrate(app)` (moves `_migrate` out of `__init__.py`, adds v2 columns and backfill).
- `api/common.py` — modify: role tuples, `company_id()`, `scope_company()`, `get_scoped_or_404()`, company-status check in `roles()`.
- `api/auth.py` — modify: login, registration, verification, reset; users scoped to company.
- `api/me.py` — create: candidate profile, CV, applications, interviews, analytics, erasure.
- `api/notifications.py` — create: notification list/count/read.
- `api/interviews.py` — create: company interview endpoints.
- `api/companies.py` — create: company profile (staff) and admin company management + outbox.
- `api/jobs.py`, `api/applications.py`, `api/reports.py`, `api/system.py`, `api/public.py` — modify: scoping, events, notifications, portal removal.
- `services/tokens.py` — create: signed tokens.
- `services/mailer.py` — create: SMTP/outbox delivery + `.ics`.
- `services/notify.py` — create: notification fan-out + message templates.
- `services/candidate_view.py` — create: `candidate_application_view(app)` (the only serializer candidates get).
- `services/events.py` — create: `record_event(app, status, actor_id)`.
- `services/pipeline.py`, `services/benchmark.py`, `services/analytics.py`, `services/audit.py`, `seed.py` — modify.

Tests (`backend/tests/`):
- `conftest.py` — create: shared `client` fixture, `token()`, `make_cv()` helpers (existing test files switch to it).
- `test_platform_auth.py`, `test_platform_candidate.py`, `test_platform_isolation.py`, `test_platform_notify.py`, `test_platform_interviews.py` — create.
- `test_api.py`, `test_review_regressions.py` — modify (portal tests → account flow; admin HR calls → manager).

Frontend (`frontend/src/`):
- `api/types.ts`, `lib/auth.tsx`, `main.tsx`, `components/Shell.tsx` — modify.
- `components/CandidateShell.tsx`, `components/NotificationBell.tsx`, `components/StageTimeline.tsx`, `components/InterviewDialog.tsx` — create.
- `pages/auth/` — create `RegisterCandidatePage.tsx`, `RegisterCompanyPage.tsx`, `VerifyEmailPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`; modify `LoginPage.tsx`.
- `pages/me/` — create `DashboardPage.tsx`, `ProfilePage.tsx`, `JobBoardPage.tsx`, `JobDetailPage.tsx`, `ApplicationsPage.tsx`, `ApplicationDetailPage.tsx`.
- `pages/` — create `NotificationsPage.tsx`, `InterviewsPage.tsx`, `CompanyProfilePage.tsx`, `admin/CompaniesPage.tsx`, `admin/OutboxPage.tsx`; modify `ApplyPage.tsx` (public board), `LeaderboardPage.tsx`, `CandidatePage.tsx`, `UsersPage.tsx`, `AnalyticsPage.tsx`; delete `StatusPage.tsx`.

Other: `supabase/schema.sql`, `.env.example`, `README.md`, `backend/requirements.txt` (+`pytest-cov`).

---

### Task 1: Data model, migration and seed

**Files:**
- Modify: `backend/app/models.py`, `backend/app/__init__.py:15-27` (call `migrate`), `backend/app/seed.py`
- Create: `backend/app/migrations.py`, `backend/tests/conftest.py`
- Test: `backend/tests/test_platform_auth.py` (model/migration tests live here first)

**Interfaces:**
- Produces:
  - `Company(company_id, name, industry, website, location, size, description, logo_url, status, created_at, approved_at, approved_by)`, `.to_dict()`; `COMPANY_STATUSES = ("pending","approved","suspended")`
  - `User` new cols: `company_id`, `email_verified: bool=False`, `phone`, `notify_email: bool=True`; relationship `company`; `to_dict()` adds `company` (`{company_id,name,status}` or None), `email_verified`, `phone`, `notify_email`.
  - `ROLES = ("admin","manager","recruiter","candidate")`, `STAFF_ROLES = ("manager","recruiter")`
  - `JobPosting.company_id` (FK companies, nullable at DB level, required by API); relationship `company`; `to_dict()` adds `company_id`, `company_name`.
  - `Candidate` new cols: `user_id` (FK users, unique, ondelete CASCADE), `company_id` (FK companies), `cv_version: int=0`, `parse_cv_version: int|None`, `cv_uploaded_at`, `parsed_at`; relationship `user`.
  - `Application.cv_version: int|None`; relationship `events` (cascade), `interviews` (cascade).
  - `HUMAN_STAGES` += `"withdrawn"`; `APPLICATION_STATUSES` += `"withdrawn"`.
  - `ApplicationEvent(event_id, application_id, status, label, actor_user_id, created_at)`.
  - `Notification(notification_id, user_id, type, title, body, link, read_at, created_at)`, `.to_dict()`.
  - `EmailOutbox(email_id, to_email, to_user_id, subject, body_text, body_html, ics, status, error, related_entity, related_id, created_at, sent_at)`, `.to_dict()` (no body_html).
  - `Interview(interview_id, application_id, scheduled_at, duration_min=45, mode, location, meeting_link, interviewers, notes_to_candidate, status="scheduled", candidate_response, created_by, created_at, updated_at)`, `.to_dict()` returns `scheduled_at` as ISO + "Z"; `INTERVIEW_MODES=("onsite","online","phone")`, `INTERVIEW_STATUSES=("scheduled","confirmed","reschedule_requested","cancelled","completed")`.
  - `AuditLog.company_id` (nullable FK).
  - `migrations.migrate(app) -> None` and `seed.seed_all(app, reset=False)` (same signature).
  - Seed accounts (all verified, pw `Lires@2026`): `admin@lires.bh` (admin); company **Gulf Tech Solutions** (approved) with `manager@lires.bh`, `recruiter@lires.bh` and the 3 existing jobs + 25 synthetic applicants (company-uploaded); company **Bahrain FinServe** (approved) with `manager@finserve.bh` and 1 job ("Data Analyst") + 6 applicants; company **Pending Startup W.L.L.** (pending) with `owner@pendingstartup.bh`; candidates `candidate@lires.bh` (Ahmed Salman, CV, applications to 2 Gulf Tech jobs and 1 FinServe job, one in `interview` with a scheduled interview) and `candidate2@lires.bh` (Fatima Ali, CV, no applications).

- [ ] **Step 1: Create `tests/conftest.py`.** Move the module-scoped `client` fixture, `token()` and a new `make_cv(name:str, skills:list[str]) -> bytes` (PDF via `seed.write_pdf` into a BytesIO) out of `test_api.py`; change `test_api.py` and `test_review_regressions.py` to import from it. Run `pytest -q` → 29 passed.
- [ ] **Step 2: Write the failing tests** in `test_platform_auth.py`:
  - `test_seed_has_companies_and_roles`: `Company.query.count()==3`; `User` with `candidate@lires.bh` has role `candidate`, `company_id is None`, `email_verified`; every `JobPosting.company_id` is not None; `manager@finserve.bh` company name == "Bahrain FinServe".
  - `test_migration_backfills_v1_database(tmp_path)`: build a SQLite file with the v1 tables (create with `create_all` from a copy of the v1 DDL kept as `tests/fixtures/v1_schema.sql`, insert 1 manager, 1 job, 1 candidate, 1 application), point `Cfg.SQLALCHEMY_DATABASE_URI` at it, `create_app(Cfg)`; assert a company named "LIRES Demo Company" with status approved exists, the job, user and candidate have its `company_id`, `user.email_verified is True`, and `applications.cv_version` column exists.
- [ ] **Step 3: Run** `pytest tests/test_platform_auth.py -q` → FAIL (no `Company`).
- [ ] **Step 4: Implement the models** above. Then `migrations.migrate(app)`: additive `ALTER TABLE … ADD COLUMN` for every new column on `users`, `job_postings`, `candidates`, `applications`, `audit_logs` (keep the v1 `hold_status`/`storage_object` entries). If any job, staff user or candidate lacks `company_id`, create (or reuse) "LIRES Demo Company" (approved) and backfill. Set `email_verified=true` where NULL. Idempotent. Rewrite `seed_all` per the Interfaces list. Candidate CVs are written with `write_pdf`; their applications are created and run through `pipeline.process_application` (heuristic engine in tests); the interview row for Ahmed is in 3 days at 10:00 Asia/Bahrain stored as UTC.
- [ ] **Step 5: Run** `pytest -q` → new tests pass. Existing tests may now fail only where the old portal or the admin-as-HR is used; those are fixed in Tasks 2 and 6. Record the failing names in the commit message.
- [ ] **Step 6: Commit** `feat(model): companies, candidate accounts, notifications, interviews; v1→v2 migration and seed`.

### Task 2: Company scoping (tenant isolation) and role changes

**Files:**
- Modify: `backend/app/api/common.py`, `api/jobs.py`, `api/applications.py`, `api/reports.py`, `api/system.py`, `api/auth.py` (users endpoints), `services/benchmark.py:166-180`, `services/analytics.py`, `services/audit.py`, `services/pipeline.py:_dedupe`
- Test: `backend/tests/test_platform_isolation.py`; update `test_api.py`, `test_review_regressions.py`

**Interfaces:**
- Consumes: Task 1 models.
- Produces (in `api/common.py`):
  - `STAFF = ("manager","recruiter")`, `MANAGERS = ("manager",)`, `ADMIN = ("admin",)`, `CANDIDATE = ("candidate",)`. (`ANY` is removed; every use is replaced by `STAFF`.)
  - `roles(*allowed)` additionally returns 403 `{"error": "Your company account is suspended"}` when the user is staff and `user.company.status == "suspended"`.
  - `company_id() -> int` (current staff user's company; aborts 403 if none).
  - `scope_company(query, model) -> Query`: filters `JobPosting.company_id`, `Application` (join JobPosting), `EvaluationReport` (join Application→JobPosting), `Candidate` (company-uploaded `company_id==cid` OR has an application to a job of `cid`), `Interview` (join Application→JobPosting), `User` (`company_id`), `AuditLog` (`company_id`).
  - `get_scoped_or_404(model, pk)` → object or 404 when it is outside the company.
  - `audit(...)` sets `company_id` from `current_user` when it is staff, else from the kwarg `company_id=` if given.
  - `multi_level(app, svc)`: the organisational population is restricted to applications of jobs with `company_id == app.job.company_id`; `other_applications` is filtered to the same company.
  - `dashboard(job, company_id: int)`: all queries are restricted to the company (signature change; callers pass `company_id()`).
  - `_dedupe`: candidate lookup restricted to `Candidate.company_id == cand.company_id` and `Candidate.user_id.is_(None)`.
  - Company erasure (`DELETE /candidates/<id>`): company-uploaded → v1 behaviour; registered candidate → delete only this company's applications where `finalized is False`, return `{"deleted_applications": n, "kept_finalized": m}`.
  - `PUT /candidates/<id>` returns 403 "Registered candidates manage their own profile" when `cand.user_id` is set.
  - Users endpoints: `GET /users` staff of own company only (admin: all users, with company name); `POST/PUT/DELETE /users` by a manager is limited to own company and roles `manager|recruiter`; the admin can create users of any role, and `company_id` is required for staff roles.
  - `GET /audit`: admin all; manager own company; recruiter 403.
  - `GET /settings` stays `STAFF + ADMIN`; `PUT /settings`, `POST /settings/test-llm` → ADMIN.

- [ ] **Step 1: Write the failing tests** in `test_platform_isolation.py`:
  - Fixture builds tokens `gt` (manager@lires.bh), `fs` (manager@finserve.bh), `adm`, and ids from Gulf Tech: `job_id`, `application_id`, `candidate_id` (company-uploaded), `report_id`, `interview_id`.
  - `test_foreign_ids_return_404` parametrised over `(method, path_template)`: `GET /jobs/{job}`, `PUT /jobs/{job}`, `POST /jobs/{job}/lock`, `DELETE /jobs/{job}`, `POST /jobs/{job}/rescore`, `GET /applications/{app}`, `PATCH /applications/{app}`, `POST /applications/{app}/reevaluate`, `POST /applications/{app}/finalize`, `DELETE /applications/{app}`, `POST /applications/{app}/report`, `GET /candidates/{cand}`, `PUT /candidates/{cand}`, `DELETE /candidates/{cand}`, `GET /candidates/{cand}/resume`, `GET /reports/{rep}`, `GET /reports/{rep}/pdf`, `GET /reports/{rep}/csv`, `GET /reports/{rep}/json`, `GET /compare?ids={app},{app2}`, `PUT /interviews/{iv}`, `POST /interviews/{iv}/cancel`, `POST /applications/{app}/interviews` → with `fs` every status == 404 (compare → 400 "Select at least two").
  - `test_lists_only_show_own_company`: with `fs`, `/jobs` codes ⊆ FinServe jobs; `/applications`, `/candidates`, `/reports`, `/interviews` contain no Gulf Tech ids; `/analytics` `by_job` only FinServe jobs; `/applications/poll?ids={gt app}` → empty items; `/applications/export.csv` has no Gulf Tech candidate names; `bulk-status` with a Gulf Tech id → `updated == 0`.
  - `test_upload_to_foreign_job_rejected`: `fs` POST `/applications/upload` with Gulf Tech `job_id` → 400 "Select a valid job posting".
  - `test_admin_has_no_hr_data_access`: `adm` GET `/applications`, `/candidates`, `/reports`, `/analytics` → 403; GET `/users` → 200 and includes both companies.
  - `test_org_benchmark_is_company_scoped`: `gt` GET `/applications/{app}` → `benchmark.organizational.population` == count of scored Gulf Tech applications.
  - `test_suspended_company_blocked`: admin suspends FinServe (direct DB update in the test); `fs` GET `/jobs` → 403 "suspended"; `/api/public/jobs` has no FinServe job. Restore afterwards.
  - `test_ranking_unchanged_after_scoping`: for a Gulf Tech job, ranks are 1..n with no gaps, ordered by score desc then CAR asc.
- [ ] **Step 2: Run** `pytest tests/test_platform_isolation.py -q` → FAIL.
- [ ] **Step 3: Implement** the Interfaces in `common.py`, then route every staff endpoint through `scope_company` / `get_scoped_or_404` (replace `get_or_404` and `X.query` in jobs, applications, reports, system). `create_job` sets `company_id=company_id()`; a job may be set to `open` only if `current_user.company.status == "approved"` and `current_user.email_verified` (else 403 with "Your company is awaiting approval" / "Verify your email first"). `_next_code` stays global.
- [ ] **Step 4: Update the existing tests** that used `admin@lires.bh` for HR actions to use `manager@lires.bh` and update the role assertions (admin → 403 on HR). Leave the portal tests for Task 6.
- [ ] **Step 5: Run** `pytest -q` → isolation tests pass; all non-portal tests pass.
- [ ] **Step 6: Commit** `feat(security): company-scoped staff API, admin limited to platform`.

### Task 3: Universal login, registration, verification, password reset

**Files:**
- Create: `backend/app/services/tokens.py`
- Modify: `backend/app/api/auth.py`, `backend/app/config.py`
- Test: `backend/tests/test_platform_auth.py`

**Interfaces:**
- Consumes: `notify.send_email_to_user` (Task 4). Until then, a stub in `tokens.py` callers is fine, but Task 4 must land before this task's email assertions; the implementer may do Task 4 first.
- Produces:
  - `tokens.make(kind: Literal["verify","reset"], user: User) -> str`, `tokens.read(kind, token: str, max_age_s: int) -> User | None`. Uses `URLSafeTimedSerializer(SECRET_KEY, salt=f"lires-{kind}")`; the payload is `{"uid", "h": sha256(password_hash)[:16]}` for reset (single use) and `{"uid","e": email}` for verify.
  - Config: `REQUIRE_EMAIL_VERIFICATION` (bool, default True), `APP_BASE_URL` (default `http://localhost:5173`), `RATE_LIMIT_REGISTER = (5, 3600)`, `RATE_LIMIT_FORGOT = (5, 900)`, `VERIFY_TTL_H = 72`, `RESET_TTL_MIN = 60`.
  - `POST /auth/login {email,password}` → `{access_token, user, home}`; `home` = `"/me"` | `"/analytics"` | `"/admin/companies"`. The `role` body field is ignored. A suspended company → 403. An inactive user → 403 (v1 text).
  - `POST /auth/register/candidate` multipart `{name,email,password,phone?,consent,file}` → 201 `{access_token,user,home:"/me"}`; creates `User(role=candidate)` + `Candidate(user_id, name, email, phone, consent=True, cv_version=1, cv_uploaded_at, resume_*, resume_text)` via `me_cv.store_cv(cand, file)` (Task 5 helper; implement it here if Task 5 isn't done — signature below). It sends the verification email. Errors: 400 for missing fields, consent not given, or bad file (v1 messages); 409 "An account with this email already exists".
  - `POST /auth/register/company` JSON `{company_name, industry?, website?, location?, size?, description?, name, email, password, title?}` → 201 `{access_token,user,home:"/analytics"}`; `Company(status="pending")` + `User(role="manager")`. It notifies all admins ("New company awaiting approval") and sends the verification email. 409 for a duplicate company name (case-insensitive) or email.
  - `POST /auth/verify-email {token}` → `{ok:true}` and sets `email_verified`; 400 "This link is invalid or has expired".
  - `POST /auth/resend-verification` (auth) → `{ok:true}`.
  - `POST /auth/forgot-password {email}` → always `{ok:true}`; emails a reset link `APP_BASE_URL/reset-password?token=…` if the user exists.
  - `POST /auth/reset-password {token,password}` → `{ok:true}`; 400 when invalid, expired or reused.
  - All registration work is in one DB transaction; on any failure the stored CV file is deleted (`storage.delete_file`).

- [ ] **Step 1: Write the failing tests:**
  - `test_register_candidate_creates_account_without_ai(monkeypatch)`: patch `LLMEngine.parse_resume` and `LLMEngine.evaluate` to raise; POST register with `make_cv("Sara Test", ["Python"])` → 201; `user.role=="candidate"`, `home=="/me"`; candidate row has `cv_version==1`, `resume_text` contains "Sara Test", `parsed_data_json` empty, `parse_cv_version is None`; an outbox row with subject containing "Verify your email" to that address.
  - `test_register_candidate_validation`: missing consent → 400 "Consent"; `.txt` file → 400 "Unsupported format"; password `short` → 400.
  - `test_register_duplicate_email_case_insensitive`: register `MANAGER@LIRES.BH` → 409, `User.query.count()` and the files in `UPLOAD_DIR` unchanged.
  - `test_register_company_pending_cannot_open_jobs`: register "Acme Bahrain" → company pending; verify email via the token from the outbox body; POST `/jobs` with status open → 403 "awaiting approval"; status draft → 201; `/api/public/jobs` doesn't list it; admins got a notification.
  - `test_unverified_candidate_cannot_apply` (asserted in Task 6 too): register; POST `/me/applications` → 403 "Verify your email".
  - `test_verify_email_token`: a bad token → 400; a good token → 200 and `email_verified` true; a token older than `VERIFY_TTL_H` (monkeypatch `max_age`) → 400.
  - `test_password_reset_flow`: forgot for an unknown email → 200 and no outbox row; forgot for `candidate2@lires.bh` → outbox row with the link; reset with the token → 200; login with the new pw → 200; the same token again → 400.
  - `test_login_returns_home_per_role`: candidate → "/me", recruiter → "/analytics", admin → "/admin/companies"; `user.company.name` present for staff.
  - `test_register_rate_limited`: 6 registrations from one IP inside the window → the 6th is 429.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `tokens.py`, config values and the endpoints above.
- [ ] **Step 4: Run** `pytest tests/test_platform_auth.py -q` → PASS.
- [ ] **Step 5: Commit** `feat(auth): universal login, candidate/company registration, email verification, password reset`.

### Task 4: Notifications, mailer and outbox

**Files:**
- Create: `backend/app/services/mailer.py`, `backend/app/services/notify.py`, `backend/app/api/notifications.py`
- Modify: `backend/app/__init__.py` (register blueprint), `backend/app/config.py`
- Test: `backend/tests/test_platform_notify.py`

**Interfaces:**
- Produces:
  - Config: `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_TLS=True`, `MAIL_FROM="LIRES <no-reply@lires.local>"`, `SMTP_TIMEOUT=10`.
  - `mailer.queue_email(to_email: str, subject: str, text: str, html: str | None = None, ics: str | None = None, to_user_id: int | None = None, related: tuple[str,int] | None = None) -> EmailOutbox` writes the row (status `queued`) and submits `deliver(email_id)` to `current_app.extensions["lires"]["executor"]` (runs inline when `ASYNC_PROCESSING` is False). It never raises.
  - `mailer.deliver(email_id: int) -> None`: with no `SMTP_HOST` → status `logged`. Otherwise `smtplib.SMTP(host, port, timeout)`, `starttls` if `SMTP_TLS`, login if a user is set, send a multipart (text + html + `invite.ics` as `text/calendar; method=REQUEST`). Success → `sent` + `sent_at`; exception → `failed` + `error=exc.__class__.__name__` (≤200 chars).
  - `mailer.build_ics(uid: str, start_utc: datetime, duration_min: int, summary: str, location: str, description: str, organizer_email: str, attendee_email: str, method: str = "REQUEST", sequence: int = 0) -> str` (RFC 5545, CRLF line endings, `DTSTART:YYYYMMDDTHHMMSSZ`, `METHOD:CANCEL` + `STATUS:CANCELLED` for cancellations).
  - `notify.notify(users: list[User], type: str, title: str, body: str, link: str, email: bool = True, ics: str | None = None, related: tuple[str,int] | None = None) -> None` writes one `Notification` per user and queues email for users with `notify_email` and `is_active`. Never raises (logs).
  - `notify.company_staff(company_id: int) -> list[User]` (active managers + recruiters).
  - `notify.send_email_to_user(user: User, subject: str, text: str)` (verification/reset; no in-app row).
  - Message templates as plain functions in `notify.py`: `on_applied(app)`, `on_evaluated(app)`, `on_failed(app)`, `on_stage_changed(app, old, new)`, `on_interview(iv, action: Literal["scheduled","rescheduled","cancelled"])`, `on_interview_response(iv)`, `on_company_status(company)`. Stage messages: shortlisted "You've been shortlisted for {job}", hold "Your application for {job} is on hold", rejected "Update on your application for {job}" (the v1 rejection wording), hired "Offer stage for {job}". `interview` stage changes made without an Interview row send no candidate email (the interview email covers it).
  - The candidate-side templates only fire when `app.candidate.user_id` is set. Interview emails also go to the `candidates.email` of company-uploaded applicants (no in-app row, no confirm link).
  - API: `GET /notifications?unread=1&limit=50` → `{items, unread}`; `GET /notifications/unread-count` → `{unread}`; `POST /notifications/read {ids?: int[], all?: bool}` → `{unread}`. Any authenticated role; users see only their own rows.
- [ ] **Step 1: Write the failing tests:**
  - `test_outbox_logged_without_smtp`: `queue_email(...)` → row status `logged`.
  - `test_smtp_failure_does_not_break_request(monkeypatch)`: set `SMTP_HOST="127.0.0.1"`, `SMTP_PORT=9`, `SMTP_TIMEOUT=1`; POST `/auth/forgot-password` for `candidate2@lires.bh` → 200 within 3 s; the outbox row status `failed`, error `ConnectionRefusedError` (or `OSError` subclass name).
  - `test_smtp_sends_multipart_with_ics(monkeypatch)`: replace `smtplib.SMTP` with a fake recording `send_message`; `queue_email(..., ics=build_ics(...))` → status `sent`; the message has a `text/calendar` part; the ics contains `BEGIN:VCALENDAR`, `DTSTART:20261205T070000Z` for 10:00 Asia/Bahrain.
  - `test_notifications_api_is_per_user`: create notifications for candidate and candidate2; each sees only their own; mark-all-read → `unread==0`.
  - `test_build_ics_cancel`: `method="CANCEL"` → contains `METHOD:CANCEL` and `STATUS:CANCELLED`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the Interfaces.
- [ ] **Step 4: Run** `pytest tests/test_platform_notify.py -q` → PASS.
- [ ] **Step 5: Commit** `feat(notify): in-app notifications, SMTP/outbox mailer, ics invites`.

### Task 5: Candidate profile, CV and "AI only on apply" pipeline change

**Files:**
- Create: `backend/app/api/me.py` (profile/CV/erasure part), `backend/app/services/candidate_view.py`
- Modify: `backend/app/services/pipeline.py`, `backend/app/__init__.py`
- Test: `backend/tests/test_platform_candidate.py`

**Interfaces:**
- Consumes: `api/applications.py` validation helpers (`allowed_file`, `sniff_ok`, `save_upload`, `push_to_supabase`, `delete_file`).
- Produces:
  - `me.store_cv(cand: Candidate, file: FileStorage) -> str | None`: returns an error message or None. It validates, saves, extracts text with `extract_text` (no LLM), deletes the previous file, increments `cv_version`, sets `cv_uploaded_at`, clears `parsed_data_json` and **auto skills** (`source != "manual"`), and sets `parse_cv_version=None`. The file-validation messages are identical to v1.
  - `GET /me/profile` → `{profile}` where `profile` = candidate-safe dict: identity fields, `expected_salary`, `notify_email`, `email_verified`, `cv: {filename, uploaded_at, version, parsed: bool}`, `parsed: {current_title, years_experience, education, highest_education_level, skills:[{skill_name, proficiency_level}]}` (read-only), `completeness: int` (0–100: name, phone, location, salary, CV, parsed, verified — equal weights).
  - `PUT /me/profile {name?, phone?, location?, expected_salary?, notify_email?}`; any other key → 400 "'{key}' can't be edited — upload a new CV to update it". Salary range 150–20,000.
  - `POST /me/cv` multipart `file` → `{profile}`; `GET /me/cv` → file download (own only).
  - `DELETE /me {password}` → `{deleted:true}`. It requires the correct password (400 otherwise), deletes the CV file(s), the candidate (cascade applications/reports/events/interviews), the notifications and outbox rows for the user, then the user; reranks the affected jobs; audits `account.erased` with `candidate_id`, `applications`, `finalized_hashes:[…]` and the affected companies' `company_id` per job (one audit row per company).
  - Pipeline change in `process_application`: read `text = cand.resume_text` and `version = cand.cv_version` once at the start. If `cand.user_id` is set: parse when `cand.parse_cv_version != version` (store profile, `parse_cv_version = version`, `parsed_at`), and **never** call `_dedupe`. Company-uploaded: v1 path unchanged. Evaluate with `text`; set `app.cv_version = version`. If the candidate's `cv_version` changed during the run, still commit this result (consistent with `version`) and leave the newer CV unparsed.
  - `candidate_view.candidate_application_view(app: Application, detail: bool = False) -> dict`: `{application_id, job:{job_id,title,code,location,employment_type,company_name}, status, stage_label, submitted_at, evaluated_at, cv_version, score (suitability_score), tier, timeline:[{status,label,at}], interviews:[candidate-safe interview dicts], withdrawn: bool, can_withdraw, can_reapply}`, plus when `detail`: `criteria:[{name, weight, score, evidence}]`, `strengths`, `gaps`, `summary`. Built from an explicit allow-list (never `app.to_dict()`).
- [ ] **Step 1: Write the failing tests:**
  - `test_cv_upload_makes_no_llm_calls(monkeypatch)`: spy counters on `parse_resume`/`evaluate`; candidate2 POST `/me/cv` → 200, `cv.version` incremented, `parsed` False; counters == 0.
  - `test_profile_rejects_parsed_field_edits`: PUT `{"skills":[…]}` → 400 containing "upload a new CV"; PUT `{"current_title":"CTO"}` → 400; PUT `{"phone":"+973 3333 4444","expected_salary":900}` → 200.
  - `test_profile_salary_range`: 50 → 400.
  - `test_cv_replaced_mid_pipeline_uses_start_version` (Review Focus 1): candidate applies (ASYNC off). Monkeypatch `LLMEngine.evaluate` to call `store_cv` with a new CV for the same candidate before returning the real result; afterwards `app.cv_version == 1`, `cand.cv_version == 2`, `cand.parse_cv_version == 1`, `app.status == "evaluated"`.
  - `test_registered_candidate_never_deduped`: a company-uploaded record with the same email exists in Gulf Tech; candidate applies; both candidate rows still exist.
  - `test_delete_me_erases_everything_including_finalized`: candidate@lires.bh has an application; the manager finalizes it; DELETE `/me` with a wrong pw → 400; with `Lires@2026` → 200; no Candidate/Application/Report/Interview/Notification rows remain for them; the CV file is gone from `UPLOAD_DIR`; an audit row `account.erased` with `finalized_hashes` non-empty and no `email` key; the job's remaining ranks are 1..n. (Reseed afterwards via a fixture so later tests have the account — the module fixture is rebuilt in this test file.)
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pytest tests/test_platform_candidate.py -q` → PASS; `pytest -q` → no regressions beyond the known portal tests.
- [ ] **Step 5: Commit** `feat(candidate): profile and CV management; AI runs only for applications; account erasure`.

### Task 6: Job board, apply, tracking, withdraw, stage notifications; portal removal

**Files:**
- Modify: `backend/app/api/me.py`, `backend/app/api/public.py`, `backend/app/api/applications.py` (PATCH/bulk events + notifications), `backend/app/services/pipeline.py` (events + notifications), `backend/app/services/scoring.py:_rerank`
- Create: `backend/app/services/events.py`
- Test: `backend/tests/test_platform_candidate.py`; rewrite the portal tests in `test_api.py` and `test_review_regressions.py`

**Interfaces:**
- Produces:
  - `events.record_event(app: Application, status: str, actor_user_id: int | None = None, label: str | None = None, commit: bool = False)`; `STAGE_LABELS = {"received":"Application received","processing":"AI screening","evaluated":"Under review","shortlisted":"Shortlisted","interview":"Interview","hold":"On hold","rejected":"Not selected","hired":"Offer","withdrawn":"Withdrawn","failed":"Needs attention"}`.
  - `GET /public/jobs` → open jobs of **approved** companies only; each item adds `company_name`, `company_location`.
  - `POST /public/apply`, `GET/POST /public/status` → **removed** (unknown API route → JSON 404).
  - `GET /me/jobs?q=&location=&type=` → same items as public plus `applied: bool`, `application_id`.
  - `POST /me/applications {job_id, expected_salary?}` → 201 `{application: candidate_application_view}`. Guards, in order: verified (403 "Verify your email before applying"), CV present (400 "Upload your CV first"), job open and company approved (400 "This position is not accepting applications"), existing application → 409 "You have already applied for this role" unless its status is `withdrawn` and not finalized (then reuse the row: `status="received"`, clear score fields, `rank=None`, new event). Creates `Application(source="platform", cv_version=None, uploaded_by=None)`, records the event `received`, `notify.on_applied`, `submit(claim_many([app]))`. Rate limit `RATE_LIMIT_APPLY` per user id.
  - `GET /me/applications` → `{items:[candidate_application_view]}`; `GET /me/applications/<id>` → `{application: view(detail=True)}` (404 if not theirs).
  - `POST /me/applications/<id>/withdraw` → status `withdrawn` (the pipeline may be running: if the status is `processing`, set `hold_status="withdrawn"` so the run ends withdrawn), clear `rank`, rerank, event, notify company staff in-app only ("{name} withdrew from {job}"), cancel future interviews (status `cancelled`, ics CANCEL emailed to the candidate).
  - `_rerank` excludes `status == "withdrawn"` (rank NULL).
  - Pipeline: `record_event(app,"processing")` on claim; on success `record_event(app, "evaluated")` (only when no human stage is held) and `notify.on_evaluated(app)` (no candidate email when re-scoring an application that was already evaluated before: check `app.evaluated_at` before the update); on failure `notify.on_failed(app)` the first time only.
  - `PATCH /applications/<id>` status change and `POST /applications/bulk-status`: when the status actually changes → `record_event` + `notify.on_stage_changed(app, old, new)`. Staff may not set `withdrawn` (400 "Only the candidate can withdraw"). Withdrawn applications can't be changed by staff (409).
- [ ] **Step 1: Write the failing tests:**
  - `test_public_jobs_only_approved_companies`: has Gulf Tech/FinServe jobs, each with `company_name`, and no Pending Startup draft.
  - `test_portal_endpoints_removed`: POST `/api/public/apply` → 404 JSON; GET `/api/public/status` → 404.
  - `test_apply_flow_runs_ai_once_and_notifies(monkeypatch)`: spy on `parse_resume`/`evaluate`. candidate2 applies to job A → 201; parse==1, evaluate==1; applies to job B → parse==1 (still), evaluate==2; `/me/applications` has 2 items with `score` not None and **no** keys `rank`, `cost_to_ability_ratio`, `recommendation`, `notes`, `interview_questions`, `benchmark`, `salary_used` anywhere in the JSON (recursive key scan); the Gulf Tech staff got notifications "New applicant" and "scored"; the candidate got "Application received" and "under review" notifications and outbox rows.
  - `test_reapply_after_cv_change_uses_new_cv`: candidate2 uploads a new CV, applies to job C → parse==2.
  - `test_apply_guards`: duplicate → 409; closed job → 400; unverified (fresh registration) → 403.
  - `test_company_sees_platform_applicant_ranked`: manager GET `/applications?job_id=A` → candidate2's item has `rank` int and `source=="platform"`; GET `/candidates/{id}` → 200 (applied), PUT → 403 "manage their own profile".
  - `test_stage_change_notifies_candidate_once`: manager PATCH status shortlisted → candidate notification "shortlisted" + outbox; PATCH shortlisted again → no new notification; bulk rejected → 1 notification each.
  - `test_withdraw_and_reapply`: withdraw → status withdrawn, rank None, other ranks contiguous, staff notified; staff PATCH → 409; apply again → 201 with the same `application_id`, status received → evaluated.
  - `test_rescore_does_not_renotify_candidate`: manager POST `/jobs/A/rescore` → candidate notification count unchanged.
  - Rewrite `test_public_portal`, `test_portal_applicant_name_is_not_overwritten_by_parser`, `test_public_apply_is_rate_limited`, `test_c2_portal_cannot_overwrite_existing_profile`, `test_i7_portal_rejects_absurd_salary` as account-flow tests with the same intent: registration typed name kept after parsing; apply rate limit per user (11th within the window → 429); a registered candidate can't overwrite a company-uploaded profile with the same email; `expected_salary` 5 on apply → 400.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pytest -q` → all pass.
- [ ] **Step 5: Commit** `feat(apply): job board, one-click apply, timeline, withdraw, stage notifications; remove anonymous portal`.

### Task 7: Interviews

**Files:**
- Create: `backend/app/api/interviews.py`
- Modify: `backend/app/api/me.py`
- Test: `backend/tests/test_platform_interviews.py`

**Interfaces:**
- Produces:
  - `POST /applications/<id>/interviews` (STAFF) `{scheduled_at: ISO-8601 with offset, duration_min: 15–480, mode, location?, meeting_link?, interviewers?, notes_to_candidate?}` → 201 `{interview}`. Rules: the application status ∈ {evaluated, shortlisted, hold, interview} (else 409 "Interviews can't be scheduled at this stage"); `scheduled_at` without an offset → 400 "Include a timezone"; in the past → 400; `mode=onsite` requires `location`; `online` requires `meeting_link` starting `https://`; at most one active (scheduled/confirmed/reschedule_requested) interview per application (409). Effects: application status → `interview` (event + no separate stage email), `notify.on_interview(iv,"scheduled")` with ics `REQUEST` (uid `interview-{id}@lires`).
  - `PUT /interviews/<id>` (STAFF) same fields → status back to `scheduled`, ics `sequence+1`, `on_interview(iv,"rescheduled")`. Not allowed when cancelled/completed (409).
  - `POST /interviews/<id>/cancel {reason?}` → `cancelled`, ics `CANCEL`; `POST /interviews/<id>/complete` → `completed` (no candidate email). Company-uploaded applicants (no account): `POST /interviews/<id>/confirm` (STAFF) is allowed for them only.
  - `GET /interviews?when=upcoming|past|all` (STAFF, scoped) → `{items:[interview + candidate_name + job_title + application_id]}`.
  - Candidate: `POST /me/interviews/<id>/confirm` → `confirmed`; `POST /me/interviews/<id>/reschedule-request {message (1–500 chars)}` → `reschedule_requested` + `candidate_response`; both notify company staff (`on_interview_response`). Only `scheduled` (or `reschedule_requested` → confirm) can be answered (409 otherwise).
  - The `Interview.sequence` column (int, default 0) is added in this task (migration entry too).
- [ ] **Step 1: Write the failing tests:**
  - `test_schedule_requires_offset_and_future` (Review Focus 4): naive → 400 "timezone"; past → 400; `2026-12-20T10:00:00+03:00` → 201 and `scheduled_at == "2026-12-20T07:00:00Z"`.
  - `test_schedule_rules`: application rejected → 409; onsite without location → 400; online with `http://` → 400; a second active interview → 409.
  - `test_schedule_notifies_candidate_with_ics`: the candidate notification "Interview scheduled" + outbox row with `ics` containing `DTSTART:20261220T070000Z`; the application status is `interview`; the timeline has an "Interview" event.
  - `test_candidate_confirm_and_reschedule_request`: confirm → confirmed, staff notified; a reschedule-request on a confirmed one → 409; staff PUT a new time → scheduled, sequence 1, candidate re-notified; the candidate requests a reschedule with a message → staff notification body contains the message.
  - `test_cancel_sends_cancel_ics`; `test_candidate_cannot_touch_others_interview` → 404.
  - `test_company_uploaded_applicant_gets_email_only`: schedule for a company-uploaded applicant with an email → an outbox row to that email, no Notification row; staff confirm → confirmed.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `pytest tests/test_platform_interviews.py -q` → PASS.
- [ ] **Step 5: Commit** `feat(interviews): scheduling, candidate confirm/reschedule, ics invites`.

### Task 8: Company profile, admin company management, analytics for both sides

**Files:**
- Create: `backend/app/api/companies.py`
- Modify: `backend/app/api/me.py`, `backend/app/services/analytics.py`, `backend/app/api/system.py`
- Test: `backend/tests/test_platform_isolation.py` (company/admin), `backend/tests/test_platform_candidate.py` (analytics)

**Interfaces:**
- Produces:
  - `GET /company` (STAFF) → `{company}`; `PUT /company` (MANAGERS) fields `name, industry, website (https? or empty), location, size, description, logo_url` → `{company}`; name uniqueness 409.
  - `GET /admin/companies?status=` (ADMIN) → `{items:[company + staff_count + job_count + open_jobs]}`; `POST /admin/companies/<id>/approve` / `suspend` → `{company}` + `notify.on_company_status` (approved: "Your company is approved — you can now publish jobs").
  - `GET /admin/outbox?status=&limit=` (ADMIN) → `{items}` (subject, to, status, error, created_at, sent_at, and `body_text` for the demo).
  - `dashboard(job, company_id)` adds `applicants_per_week: [{week: "YYYY-Www", count}]` (last 8 weeks), `upcoming_interviews: [{interview_id, scheduled_at, candidate_name, job_title, status}]` (next 5), `kpis.platform_applicants` (source=platform count).
  - `GET /me/analytics` (CANDIDATE) → `{completeness, by_stage: {stage_label: count}, scores: [{job_title, company_name, score, tier}], avg_score, top_gaps: [{skill, count}] (top 5 from evaluation gaps), skills_vs_market: [{skill, you, market, prevalence}] (from MarketBenchmark for the titles applied to, top 8), upcoming_interviews}`. No rank, CAR or other candidates.
- [ ] **Step 1: Write the failing tests:** `test_admin_approves_company_and_notifies`; `test_manager_edits_own_company_only` (recruiter PUT → 403); `test_company_dashboard_has_weekly_and_interviews`; `test_candidate_analytics_shape_and_privacy` (keys present; recursive scan has no `rank`/`cost_to_ability_ratio`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `pytest -q` → PASS.
- [ ] **Step 5: Commit** `feat: company profile, admin company approval and outbox, candidate and company analytics`.

### Task 9: Frontend — auth pages, role routing, shells, notifications

**Files:**
- Modify: `frontend/src/api/types.ts`, `lib/auth.tsx`, `main.tsx`, `components/Shell.tsx`, `pages/LoginPage.tsx`
- Create: `components/CandidateShell.tsx`, `components/NotificationBell.tsx`, `pages/auth/*.tsx` (5 pages), `pages/NotificationsPage.tsx`, `pages/admin/CompaniesPage.tsx`, `pages/admin/OutboxPage.tsx`

**Interfaces:**
- Consumes: the Task 3/4/8 endpoints.
- Produces:
  - `Role = "admin"|"manager"|"recruiter"|"candidate"`; `User` adds `company?: {company_id:number; name:string; status:"pending"|"approved"|"suspended"} | null; email_verified: boolean; phone?: string; notify_email: boolean`; new types `Notification`, `Interview`, `CandidateApplication`, `CandidateProfile`, `Company`, `OutboxEmail`, `TimelineEvent`.
  - `useAuth()` adds `register(kind: "candidate"|"company", payload: FormData | object) => Promise<User>`, `home: string`, `refresh(): Promise<void>`; `login()` returns `{user, home}` and navigates to `home`. `ROLE_LABEL.candidate = "Candidate"`, `admin = "Platform Admin"`, `manager = "HR Manager"`, `recruiter = "Recruiter"`.
  - Routes: public `/login`, `/register`, `/register/company`, `/verify-email`, `/forgot-password`, `/reset-password`, `/careers`. Candidate layout (CandidateShell) `/me/*`, `/notifications`. Staff layout (Shell) the v1 pages + `/interviews`, `/company`, `/notifications`. Admin layout (Shell with admin nav) `/admin/companies`, `/admin/outbox`, `/users`, `/settings`. `RequireRole` guard → redirect to `home`. `*` → `home` or `/login`.
  - `NotificationBell`: polls `/notifications/unread-count` every 30 s while the tab is visible, dropdown with the last 8 and "Mark all read", click → `link`.
  - Banners: unverified ("Verify your email — Resend link"), pending company ("Your company is awaiting approval; you can prepare drafts").
  - The login page has no role selector; links to both registrations and forgot-password. The candidate register form: name, email, password + confirm, phone, CV drop-zone (PDF/DOCX ≤10 MB), consent checkbox with the PDPL text, which states the CV is processed by AI only when applying.
  - Styling: reuse the Stitch tokens and the `ui.tsx` components; CandidateShell = the same header style with nav Dashboard · Jobs · Applications · Profile.
- [ ] **Step 1:** Update types/auth/routing; build the auth pages, shells, bell, notifications and admin pages.
- [ ] **Step 2: Run** `cd frontend && npm run build` → exit 0, no TS errors.
- [ ] **Step 3: Smoke-test** with the backend running (`flask --app wsgi seed` + `run`, `npm run dev`): log in as each seeded role → lands on the right home; register a candidate with `samples/` CV → `/me`, unverified banner; open the admin outbox → the verification email body has a link; follow it → verified. Expected: no console errors.
- [ ] **Step 4: Commit** `feat(ui): universal login, registration, role-based shells, notifications, admin companies/outbox`.

### Task 10: Frontend — candidate area

**Files:**
- Create: `pages/me/DashboardPage.tsx`, `ProfilePage.tsx`, `JobBoardPage.tsx`, `JobDetailPage.tsx`, `ApplicationsPage.tsx`, `ApplicationDetailPage.tsx`, `components/StageTimeline.tsx`
- Modify: `pages/ApplyPage.tsx` → public `/careers` board (cards with company name; Apply → `/login?next=/me/jobs/:id`); delete `pages/StatusPage.tsx`

**Interfaces:**
- Consumes: the Task 5–8 `/me/*` endpoints.
- Produces:
  - Dashboard: completeness ring + checklist, KPI tiles (applications, avg score, interviews upcoming), score per application bar (Recharts), top gaps list, skills-vs-market bars, upcoming interview cards.
  - Profile: editable contact/salary/email toggle; CV card (filename, version, uploaded date, Replace CV, Download) with the note "Changing your CV doesn't change applications already scored; companies may re-score with your latest CV"; read-only "What the AI read from your CV" (title, experience, education, skills) shown after the first application, else "Your CV will be read by AI when you apply to your first job"; Danger zone "Delete my account" (password confirm, lists what is erased).
  - Job board: search + filters, cards (title, company, location, type, key skills, posted), Applied badge; JobDetail: description/requirements, Apply button (expected salary optional prefill) with the disabled reasons shown (verify email / upload CV).
  - Applications: list with StageTimeline (Received → AI screening → Under review → Shortlisted → Interview → Offer; Not selected / Withdrawn / Needs attention as terminal states), score chip; polls every 5 s while any is `received|processing`. Detail: score gauge, tier, criterion bars with evidence, strengths, gaps, summary, interview card(s) with Confirm / Request another time (message dialog) and "Add to calendar" (downloads the ics, built client-side from the interview fields), Withdraw button.
- [ ] **Step 1:** Build the pages. **Step 2:** `npm run build` → exit 0.
- [ ] **Step 3: Smoke-test** as `candidate2@lires.bh`: apply to a job → the timeline moves to Under review within ~10 s, the score shows; withdraw → Withdrawn; re-apply works; replace the CV → version 2. As `candidate@lires.bh`: confirm the seeded interview. No console errors.
- [ ] **Step 4: Commit** `feat(ui): candidate dashboard, profile and CV, job board, application tracker, interview responses`.

### Task 11: Frontend — company additions

**Files:**
- Create: `pages/InterviewsPage.tsx`, `pages/CompanyProfilePage.tsx`, `components/InterviewDialog.tsx`
- Modify: `components/Shell.tsx` (NAV adds Interviews, Company Profile; roles updated; admin nav), `pages/LeaderboardPage.tsx`, `pages/CandidatePage.tsx`, `pages/UsersPage.tsx`, `pages/AnalyticsPage.tsx`, `pages/JobsPage.tsx`

**Interfaces:**
- Produces:
  - Leaderboard: a "Fit" column badge from `evaluation.recommendation.verdict` (Recommended / Consider / Not recommended colours), Source badge (Platform / Uploaded), withdrawn rows greyed with rank "—", drawer gains a "Schedule interview" button (InterviewDialog) and the current interview status. **The rank column, sorting and filters stay as v1.**
  - InterviewDialog: date, time (local, converted with the browser offset to an ISO string with offset), duration, mode, location/link, interviewers, notes; also used for reschedule.
  - Interviews page: Upcoming / Past tabs, rows with candidate, job, time (local), mode, status chip, actions Reschedule / Cancel / Mark completed / Confirm (company-uploaded only), the candidate's reschedule message shown.
  - Candidate page: for registered candidates the profile is read-only with the note "Managed by the candidate"; the verification controls are hidden.
  - Jobs page: Open is disabled with a tooltip for pending/unverified; the company name in the header.
  - Analytics: "Applicants per week" line and "Upcoming interviews" card.
  - Users page: scoped; role options manager/recruiter for managers.
- [ ] **Step 1:** Build. **Step 2:** `npm run build` → exit 0.
- [ ] **Step 3: Smoke-test** as `manager@lires.bh`: see candidate2's application ranked with a Fit badge, schedule an interview → appears on Interviews; as candidate2, the invite and notification appear; confirm → the manager sees Confirmed. As `manager@finserve.bh`: none of the Gulf Tech data is visible anywhere. No console errors.
- [ ] **Step 4: Commit** `feat(ui): interviews, fit badges, company profile, scoped users, analytics additions`.

### Task 12: Docs, config, schema, coverage and full verification

**Files:**
- Modify: `supabase/schema.sql` (new tables and columns + RLS enabled on the new tables), `.env.example` (SMTP_*, MAIL_FROM, APP_BASE_URL, REQUIRE_EMAIL_VERIFICATION), `README.md` (v2 quick start, demo accounts table, email setup incl. Gmail app password, endpoints, how the requirements map to the code incl. the new FR-13…FR-18 names used in the report: FR-13 Account registration & verification, FR-14 Candidate profile & CV, FR-15 Job board & application, FR-16 Application tracking, FR-17 Notifications, FR-18 Interview scheduling, FR-19 Multi-company tenancy), `backend/requirements.txt` (+`pytest-cov>=5`), `docker-compose.yml` (pass the SMTP env).
- [ ] **Step 1:** Update the files.
- [ ] **Step 2: Run** `cd backend && pytest -q --cov=app --cov-report=term-missing | tail -40` → all pass; record the total coverage in the README "Tests" section.
- [ ] **Step 3: Run** `cd frontend && npm run build` → exit 0; `flask --app wsgi seed --reset && flask --app wsgi run` with the built frontend → full journey smoke (candidate register → verify via outbox → apply → company sees rank and fit → schedule → candidate confirms → stage hired → candidate sees Offer) with no console errors.
- [ ] **Step 4: Run** the test suite once against Postgres if `DATABASE_URL` is available (else note it in the README as the remaining recommendation).
- [ ] **Step 5: Commit** `docs: v2 README, env, Supabase schema, coverage`.

---

## Self-review notes

- Spec coverage: §5.1 → Tasks 2, 3, 8; §5.2 → Tasks 3, 9; §5.3 → Task 1 (+ `Interview.sequence` in Task 7); §5.4 → Tasks 5, 6; §5.5 → Task 2; §5.6 → Tasks 4, 6, 7; §5.7 → Tasks 7, 11; §5.8 → Tasks 5, 8, 10, 11 (ranking kept + tested in Tasks 2 and 6); §5.9 → Tasks 9–11; §5.10 → Tasks 3–8; §5.11 → Task 1; §5.12 → every task + Task 12.
- Ordering note: Task 3 queues email through Task 4's `mailer`; the executor may do Task 4 before Task 3.
