# LIRES v2 — LLM-Based Intelligent Recruitment Evaluation System

CSC 425/426 graduation project, Applied Science University (supervisor Prof. Hilal Al-Bayatti).

LIRES is a recruitment platform shared by **candidates** and **companies**, behind one login:

- **Candidates** register with their CV and keep a profile. They browse jobs, apply in one click, and follow every
  stage of each application. They see their own AI score, strengths and gaps, get notifications (in-app and by
  email), and confirm interviews.
- **Companies** post jobs with weighted rubrics. They get notified about new applicants, see each applicant's
  AI score, their **rank** for the job and whether they fit it. They also run analytics and the multi-level
  benchmark, use the Cost-to-Ability Ratio, and schedule interviews that are sent automatically.
- A **platform administrator** approves companies, manages users and settings, and can see the email outbox.
  The administrator has **no access** to CVs or applications.

**The AI rule:** a candidate's CV is stored when they register, and they can replace it from their profile.
Storing or replacing a CV **never** calls the AI. The CV goes to the LLM only when the candidate **applies to a
job**. It is parsed once per CV version and scored once per job, against that job's rubric. The scoring
system, the ranking and the Cost-to-Ability Ratio are unchanged from v1.

| Layer | Technology |
|---|---|
| Presentation | React 18 + TypeScript + Vite, Tailwind (Stitch design tokens), Recharts, Axios |
| Application | Python 3.11+ · Flask 3 · SQLAlchemy ORM · JWT auth · pdfplumber / python-docx · reportlab · smtplib |
| LLM engine | **Ollama** running Llama 3 (`llama3.1:8b` by default) with JSON-schema structured output; deterministic fallback |
| Data | **Supabase PostgreSQL** (JSONB columns + RLS script); SQLite fallback for local development |
| Market API | RapidAPI JSearch salary estimates (optional), otherwise the bundled GCC reference dataset |

---

## 1. Quick start (local development)

**Prerequisites:** Python 3.11+, Node 20+, and [Ollama](https://ollama.com/download) for real LLM scoring.

```bash
# 1) LLM (optional but recommended)
ollama pull llama3.1:8b          # ~4.7 GB; keep `ollama serve` running (port 11434)

# 2) Backend
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy ..\.env.example .env        # macOS/Linux: cp ../.env.example .env   (edit as needed)
flask --app wsgi seed            # demo companies, users, jobs, applicants, candidate accounts, an interview
flask --app wsgi run --port 5000

# 3) Frontend (new terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173  (proxies /api → :5000)
```

For a production-style single server, run `cd frontend && npm run build`; Flask then serves the built app at
**http://localhost:5000** (set `APP_BASE_URL=http://localhost:5000` so links in emails point there).

### Upgrading an existing v1 database

Just start the new backend. `backend/app/migrations.py` adds the new tables and columns. It also creates
**"LIRES Demo Company"** (approved) and attaches every existing job, HR user and uploaded CV to it, so nothing is
lost. Existing accounts are marked as email-verified. On Supabase, you can also run `supabase/schema.sql` again:
it is idempotent and adds the v2 tables, the RLS settings and the new `role` constraint.

### Demo accounts (password `Lires@2026`)

| Who | Email | Lands on | Shows |
|---|---|---|---|
| Candidate | candidate@lires.bh | /me | 3 applications (2 companies), an interview waiting for confirmation |
| Candidate (fresh) | candidate2@lires.bh | /me | CV uploaded, no applications yet: apply to see the AI run |
| HR Manager, Gulf Tech Solutions | manager@lires.bh | /analytics | jobs, rubrics, ranked leaderboard, interviews, users |
| Recruiter, Gulf Tech Solutions | recruiter@lires.bh | /analytics | everything except rubrics, stage decisions and users |
| HR Manager, Bahrain FinServe | manager@finserve.bh | /analytics | a second company: sees none of Gulf Tech's data |
| Pending company owner | owner@pendingstartup.bh | /analytics | "awaiting approval" banner, can only prepare drafts |
| Platform admin | admin@lires.bh | /admin/companies | approve the pending company, email outbox, users |

The public job board is at **/careers** (no sign-in needed).

## 1b. Desktop app (Windows)

After the one-time setup in section 1 (backend virtual environment, `backend\.env`, Node.js), LIRES can run as a
desktop application: one double-click starts everything and closing the window stops everything.

```bat
desktop\setup.bat        :: once: installs the window component (pywebview) and creates the LIRES shortcuts
```

Then start LIRES from the **LIRES** icon on the Desktop or in the Start menu (or double-click `LIRES.bat`). The launcher
(`desktop/launcher.py`):

1. shows a **loading screen** with the progress of each step;
2. starts **Ollama** (`ollama serve`) if it is installed and not already running, and downloads the AI model
   (`llama3.1:8b`) the first time, with a percentage and a **Continue without waiting** button;
3. rebuilds the **interface** (`npm run build`) only when its source files changed since the last build;
4. starts the **backend** (waitress), which also serves the interface, at `http://localhost:5000`;
5. opens LIRES in its own window (Microsoft Edge WebView2). LIRES never opens in a web browser: if the window
   component is missing, a message explains how to install it.

Starting LIRES a second time while it is open shows "LIRES is already open."

Closing the window stops the backend and Ollama. Optional settings in `backend\.env`:
`DESKTOP_STOP_OLLAMA=always|started|never` (default `always`: also stops an Ollama that was already running) and
`LIRES_PORT=5000`. Logs are in `desktop\logs\`. Email links use `http://localhost:5000` in desktop mode.

## 1c. Build the installer (move LIRES to another PC)

`desktop\packaging\build.bat` turns this repository into one setup file, `dist-installer\LIRES-Setup-1.0.0.exe`.
The PC that runs the setup needs no Python, Node.js or source code.

**On your PC, once:** install Python 3.12 (tick "Add python.exe to PATH"), Node.js 20+, and Inno Setup 6
(`winget install JRSoftware.InnoSetup`). Make sure `backend\.env` holds your settings.

**Build:** double-click `desktop\packaging\build.bat`. It builds the interface, packages LIRES with PyInstaller into
`LIRES.exe` and compiles the installer. The first build takes several minutes. Output folders `build\` and
`dist-installer\` are not committed.

> **Keep the setup file private.** It contains your `backend\.env` (database password and email key) and the CVs in
> `backend\uploads`, so the new PC connects to the same Supabase database straight away.

**Install on another PC:** copy the setup file and run it. There is no administrator prompt. Windows SmartScreen may
say "Windows protected your PC" because the file is not code-signed: click **More info → Run anyway**. Setup:

1. installs LIRES to `%LOCALAPPDATA%\Programs\LIRES` with Desktop and Start Menu icons;
2. installs the Microsoft Edge WebView2 Runtime if it is missing (the engine of the LIRES window);
3. offers **Download and install Ollama** (ticked, shown only when Ollama is missing);
4. offers **Download the AI model now (about 4.9 GB)** (ticked, shown only when the model is missing). A LIRES window
   shows the download progress. Untick it to download the model the first time LIRES starts instead.

The installed app keeps its settings, uploaded CVs and logs in `%LOCALAPPDATA%\LIRES` (`.env`, `uploads\`, `logs\`).
Reinstalling or upgrading never overwrites them. Uninstalling (Windows Settings → Apps) asks whether to delete them.

## 2. Email

Every email is written to the `email_outbox` table first.

- **No SMTP configured** (default): emails get status `logged` and appear in **Admin → Email Outbox**, including
  the verification and password-reset links. This is how to demo the flows without a mail server.
- **SMTP configured:** emails are sent in the background (`sent` / `failed`). A failure never breaks the request
  that triggered it. Gmail example for `.env`:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASSWORD=<16-character Google App Password>
MAIL_FROM=LIRES <you@gmail.com>
APP_BASE_URL=http://localhost:5173
```

Interview invitations carry an `invite.ics` calendar file (RFC 5545; updates and cancellations use the same UID).

## 3. Docker (everything including Ollama)

```bash
cp .env.example .env             # optional: DATABASE_URL for Supabase, SMTP_* for real email
docker compose up --build        # → http://localhost:5000
```

## 4. Connecting Supabase

1. Supabase → **Project Settings → Database → Connection string → URI** (pooler, port 6543).
2. Put it in `backend/.env` as `DATABASE_URL=postgresql://postgres.<ref>:<password>@…:6543/postgres`.
   The app adds the installed `psycopg2` driver to the URL itself.
3. In the Supabase **SQL editor**, run `supabase/schema.sql`. It creates or upgrades the tables and enables
   **Row Level Security** so the public anon key can read nothing except open jobs of approved companies.
4. Optional resume storage: create a private bucket `resumes` and set `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`.

## 5. How the requirements map to the code

| Requirement | Implementation |
|---|---|
| FR-01 Resume upload (company, PDF/DOCX, 50/batch) | `api/applications.py::upload`: validation, background worker pool; company-private records |
| FR-02 LLM resume parsing | `services/llm_engine.py::parse_resume`; for candidate accounts, once per CV version (`pipeline.process_application`) |
| FR-03 Job descriptions & criteria | `api/jobs.py`: rubric validation (weights = 100 %), lock; publishing needs an approved company and a verified email |
| FR-04 Suitability score 0–100 | LLM scores each criterion → `services/scoring.py::weighted_score` |
| FR-05 Ranking | `scoring.rerank_job`: per job, score desc, ties by lower CAR; withdrawn applications are unranked |
| FR-06/07/08 Local · Org · Market benchmark | `services/benchmark.py::multi_level`; the organisational level uses the company's own history |
| FR-09 Report incl. **Cost-to-Ability Ratio** | `LLMEngine.compute_cost_to_ability_ratio`, `services/reports.py` |
| FR-10 Dashboard | `services/analytics.py::dashboard` (company-scoped, plus applicants/week and upcoming interviews) |
| FR-11 RBAC | roles `admin`, `manager`, `recruiter`, `candidate`; `@roles(...)` + `scope_company()` on every endpoint |
| FR-12 PDF/CSV export | reportlab PDF dossier; CSV for leaderboard, comparison, report, dashboard |
| **FR-13** Account registration & verification | `api/auth.py`: candidate (with CV) / company sign-up, email verification, password reset (`services/tokens.py`) |
| **FR-14** Candidate profile & CV | `api/me.py`: profile, CV upload/replace (`services/cv.py`, **no AI**), parsed profile read-only, account erasure |
| **FR-15** Job board & application | `api/public.py`, `api/me.py::apply`: one click; the AI runs here |
| **FR-16** Application tracking | `application_events` timeline, `services/candidate_view.py` (candidate-safe allow-list) |
| **FR-17** Notifications | `services/notify.py` (in-app + email), `services/mailer.py` (SMTP / outbox), `api/notifications.py` |
| **FR-18** Interview scheduling | `api/interviews.py` + candidate confirm / request another time in `api/me.py`; `.ics` invites |
| **FR-19** Multi-company tenancy | `companies` table, admin approval (`api/companies.py`), `scope_company()` isolation |
| NFR-06 Maintainability (≥ 80 % coverage) | **86 %** statement coverage (`pytest --cov=app`) |
| NFR-08 Immutability & audit | finalized evaluations are hashed and can't be deleted by staff; the audit log carries `company_id` |
| NFR-09 PDPL / GDPR | consent at registration; `DELETE /api/me` erases everything (erasure overrides finalization; the audit keeps only hashes) |

### ERD → tables
`users`, `companies`, `job_postings`, `candidates`, `applications`, `application_events`, `evaluation_reports`,
`skill_profiles`, `market_benchmarks`, `interviews`, `notifications`, `email_outbox`, `audit_logs`, `system_settings`.

## 6. Tests

```bash
cd backend
pytest -q                                 # 115 tests on SQLite (about 4 minutes)
pytest -q --cov=app --cov-report=term     # coverage report (86 % at v2)

# The same suite on PostgreSQL: every test app gets its own throwaway database
TEST_PG_SERVER=postgresql+psycopg2://postgres@127.0.0.1:5432/postgres \
PG_TEST_ADMIN_URL=postgresql://postgres@127.0.0.1:5432/postgres pytest -q
```

| File | What it proves |
|---|---|
| `test_api.py`, `test_review_regressions.py` | the v1 behaviour and the v1.1 code-review fixes still hold |
| `test_platform_isolation.py` | each company sees only its own data (every endpoint is tried with another company's ids); the admin sees no CVs; ranking is unchanged |
| `test_platform_auth.py` | registration, verification, reset, login routing, the v1→v2 migration, rate limits |
| `test_platform_candidate.py` | **no AI on CV upload**, AI once per CV version / once per job, candidate privacy, withdraw/re-apply, stage emails, erasure |
| `test_platform_interviews.py` | timezone rules, confirm / reschedule / cancel, `.ics` invites, email-only invites for uploaded CVs |
| `test_platform_notify.py` | outbox, SMTP success / failure, per-user notifications |
| `test_platform_companies.py` | admin approval, company profile, analytics for both sides |
| `test_postgres_upgrade.py` | a Supabase database created with the v1 `schema.sql` accepts candidate accounts after the upgrade |

## 7. Project structure

```
backend/app/
  models.py, migrations.py       ERD + additive v1→v2 upgrade
  api/  auth (login, registration, users) · me (candidate) · jobs · applications · interviews · companies
        notifications · reports · system · public
  services/  llm_engine · pipeline · scoring · benchmark · reports · analytics · cv · tokens · mailer · notify
             events · candidate_view · storage · text_extraction · audit
frontend/src/
  pages/auth/   login, candidate & company registration, verify email, password reset
  pages/me/     candidate dashboard, profile & CV, job board, job detail, applications, application detail
  pages/        company pages (analytics, jobs, rubrics, upload, leaderboard, interviews, reports, …), notifications
  pages/admin/  companies, email outbox
  components/   Shell (staff/admin), CandidateShell, NotificationBell, StageTimeline, InterviewDialog, InterviewCard
supabase/schema.sql              tables + RLS (idempotent, upgrades v1)
docs/superpowers/                v2 design and implementation plan
```

## 8. Main API endpoints (`/api`)

**Accounts:** `POST /auth/login` · `POST /auth/register/candidate` · `POST /auth/register/company` ·
`POST /auth/verify-email` · `POST /auth/resend-verification` · `POST /auth/forgot-password` · `POST /auth/reset-password`

**Candidate:** `GET/PUT /me/profile` · `GET/POST /me/cv` · `DELETE /me` · `GET /me/jobs` · `POST /me/applications` ·
`GET /me/applications[/:id]` · `POST /me/applications/:id/withdraw` · `POST /me/interviews/:id/confirm` ·
`POST /me/interviews/:id/reschedule-request` · `GET /me/analytics`

**Company:** `GET/PUT /company` · `GET/POST/PUT /jobs` · `POST /applications/upload` · `GET /applications?job_id=` ·
`PATCH /applications/:id` · `POST /applications/:id/interviews` · `GET /interviews` · `PUT /interviews/:id` ·
`POST /interviews/:id/cancel|complete|confirm` · `GET /compare` · `GET /reports` · `GET /analytics`

**Admin:** `GET /admin/companies` · `POST /admin/companies/:id/approve|suspend` · `GET /admin/outbox` · `GET/POST /users` · `PUT /settings`

**Everyone signed in:** `GET /notifications` · `GET /notifications/unread-count` · `POST /notifications/read`

**Public:** `GET /public/jobs` · `GET /health`
