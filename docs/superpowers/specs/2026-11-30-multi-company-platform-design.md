# LIRES v2 — Multi-company recruitment platform (design)

Date: 2026-11-30 · Author: Claude with Ebrahim · Status: approved by Ebrahim 2026-11-30 — build Phase 1 now; Phases 2–3 are Future Work in the CSC426 report

## 1. Intent and why

LIRES v1 is an internal HR tool for one organisation: HR staff upload CVs, the LLM parses and scores them
against a job rubric, and HR ranks, compares and reports. Applicants could only use an anonymous portal.

Ebrahim is moving to the **final product and the final CSC426 report**. The product becomes a platform where
**candidates** and **companies** both have accounts, behind **one universal login**:

- Candidates register (with their CV), keep a profile, browse jobs, apply, watch their applications move
  through the pipeline, see analytics about themselves, and get notified (in-app and by email) of every change.
- Companies post jobs, get notified about new applicants, see each applicant's AI score and whether they fit
  the job, **see the ranking of all applicants for each of their jobs (the v1 ranking system, unchanged)**,
  run analytics, and schedule interviews that are sent to the candidate by email and in-app.

Ebrahim's own rules (fixed):

1. **The scoring system stays exactly as it is** (rubric-weighted 0–100 suitability, tiers, recommendation,
   cost-to-ability ratio, multi-level benchmark, report, finalize/hash).
2. **The CV is uploaded at registration and can be replaced from the profile.**
3. **The CV is sent to the AI only when the candidate applies to a job.** Registration and CV replacement
   never call the LLM.
4. **Option A:** one platform shared by many companies, every company's data isolated.

Success = a demo where a new candidate registers, applies, is scored, sees progress; the company sees the
applicant and score, schedules an interview; the candidate is emailed and confirms — and the report can
describe it, with tests proving it.

## 2. Goals, non-goals, anti-goals

**Goals**
- Universal login + self-registration for candidates and companies; email verification; password reset.
- Candidate area: dashboard/analytics, profile + CV, job board, one-click apply, application tracker,
  interview invites, notifications, delete-my-account.
- Company area: everything v1 HR had (jobs, rubrics, upload, leaderboard, compare, reports, analytics,
  users) **scoped to the company**, plus new-applicant notifications, interview scheduling, company profile.
- Platform admin: approve/suspend companies, platform users, settings, audit, email outbox.
- Automated notifications: in-app + email (SMTP when configured, outbox always).
- Tests that prove tenant isolation, the "AI only on apply" rule, notifications and the interview flow.

**Extended goals — Phase 2 (detailed in §5.13; Future Work for now, Ebrahim's decision)**
- Messaging chat between candidate and company (per application).
- Multi-language UI: English and Arabic (right-to-left).
- Calendar sync for interviews (Google Calendar / Outlook).
- Mobile apps.
- SMS / WhatsApp notifications.
- AI hosted in the cloud instead of locally (Ollama becomes optional).
- Payments / subscriptions for companies.

**Phase 3 goals (detailed in §5.14; Future Work for now)**
- Video interviewing inside LIRES.
- An AI assistant chat-bot for candidates.
- Job-board syndication (LinkedIn / Indeed / Google Jobs).

**Non-goals**
- None beyond the anti-goals below; anything else is Future Work in the report.

**Anti-goals (a failure even if it "works")**
- Any company can see another company's jobs, applicants, reports or analytics.
- The LLM runs at registration or CV upload.
- A candidate sees another candidate's data, their own rank, cost-to-ability ratio, HR notes or the
  generated interview questions.
- Emails that fail silently break the request (sending must never fail an API call).
- Breaking v1 behaviour that the report already describes (scoring, CAR, finalize/hash, erasure, audit).

## 3. Constraints

- Keep the stack: Flask 3 + SQLAlchemy, React 18 + TS + Vite + Tailwind (Stitch "Executive Precision"
  tokens), heuristic fallback, Supabase Postgres with SQLite fallback. LLM: Ollama in Phase 1, cloud provider from
  Phase 2 (§5.13).
- Existing databases must upgrade in place (additive migration in `_migrate`, matching `supabase/schema.sql`).
- All 29 existing tests keep passing (updated only where v2 deliberately changes behaviour, e.g. the
  anonymous portal), plus new tests.
- Ebrahim's working preference: complete files, explicit run steps.

## 4. Approaches (decided)

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | One platform, `companies` table, every HR query scoped to the user's company, new `candidate` role | More endpoints to scope; risk of a missed filter, mitigated by a per-endpoint isolation test | **Chosen** |
| B | Single employer + candidate accounts | ~40 % less work, but doesn't meet "companies post jobs" or the product goal | Rejected |
| C | Separate candidate app/API | Duplicates auth, storage, pipeline | Rejected |

## 5. Design

### 5.1 Roles and accounts

| Role | `company_id` | Can |
|---|---|---|
| `admin` (Platform Admin) | null | companies (approve/suspend), all users, settings, LLM test, audit log, email outbox. **No access to candidate CVs/applications** (PDPL least privilege). |
| `manager` (Company HR Manager) | required | everything v1 HR Manager did, inside their company; manage their company's users and profile; schedule interviews |
| `recruiter` (Company Recruiter) | required | everything v1 Recruiter did, inside their company; schedule interviews |
| `candidate` | null | own profile, CV, applications, interviews, notifications, analytics |

- `users` gains `company_id` (FK, nullable), `email_verified` (bool), `phone`, `notify_email` (bool, default true).
- **Company self-registration** creates the company (status `pending`) and its first user as `manager`.
  A pending company can log in, complete its profile and draft jobs, but **cannot open jobs** (jobs of
  non-approved companies are never listed publicly). Admin approves → status `approved`, email sent.
  Suspended company: its users' logins are refused with a clear message and its jobs leave the job board.
- Company managers create further staff (manager/recruiter) for their own company only (v1 Users page, scoped).
- **Email verification**: on register, a signed token link is emailed. Unverified users can log in and see
  a banner; candidates cannot apply and companies cannot open jobs until verified. `REQUIRE_EMAIL_VERIFICATION`
  env (default true). Seeded demo users are verified.
- **Password reset**: "Forgot password" → emailed signed token (1 h) → set new password. Same response
  whether the email exists or not (no enumeration). Rate limited.
- Tokens: `itsdangerous` URLSafeTimedSerializer with `SECRET_KEY` (ships with Flask); reset token salted with
  the current password hash so it is single-use.

### 5.2 Universal login (one page)

`/login`: email + password (the v1 role selector is removed — the role comes from the account).
Links: "Create a candidate account", "Register your company", "Forgot password?".
After login, route by role: candidate → `/me`, manager/recruiter → `/analytics`, admin → `/admin/companies`.
The `/api/auth/login` response is unchanged in shape (`access_token`, `user`); `user` now includes
`company` (id, name, status) and `email_verified`.

### 5.3 Data model changes

New tables:

- `companies`: company_id, name (unique, case-insensitive), industry, website, location, size, description,
  logo_url (optional, text), status (`pending|approved|suspended`), created_at, approved_at, approved_by.
- `notifications`: notification_id, user_id (FK, cascade), type, title, body, link (frontend path),
  read_at, created_at (indexed by user_id, read_at).
- `email_outbox`: email_id, to_email, to_user_id (nullable), subject, body_text, body_html, ics (text, nullable),
  status (`queued|sent|failed|logged`), error (short), created_at, sent_at, related_entity, related_id.
- `interviews`: interview_id, application_id (FK cascade), scheduled_at (UTC), duration_min, mode
  (`onsite|online|phone`), location, meeting_link, interviewers (text), notes_to_candidate, status
  (`scheduled|confirmed|reschedule_requested|cancelled|completed`), candidate_response (text),
  created_by, created_at, updated_at.
- `application_events`: event_id, application_id (FK cascade), status, label, created_at, actor_user_id —
  a timeline so the candidate tracker shows *when* each stage happened.

Changed tables:

- `job_postings.company_id` (FK, required for new rows).
- `candidates.user_id` (FK users, unique, nullable) — set for **registered candidates** (one profile per
  account). `candidates.company_id` (FK, nullable) — set for **CVs uploaded by a company's recruiter**
  (company-private records, v1 behaviour). Exactly one of the two is set.
- `candidates` gains `cv_uploaded_at`, `parsed_at`, `parse_cv_version` (int) and `cv_version` (int) so the
  system knows whether the current CV has been parsed yet.
- `applications.source` values become `recruiter | platform` (v1 `portal` kept readable for old rows).
  `applications` gains `cv_version` (which CV the score was computed from).

**Migration for existing databases:** add the columns; create a company "LIRES Demo Company" (approved);
attach all existing jobs, staff users (manager/recruiter) and existing candidates (`company_id`) to it;
mark existing users verified. Admin stays platform-level.

### 5.4 The CV and the "AI only on apply" rule

- **Register / replace CV** (`POST /api/me/cv`): validate (PDF/DOCX, size, magic bytes — reuse v1 checks),
  store file (local + optional Supabase Storage), extract plain text (pdfplumber/python-docx is not AI),
  bump `cv_version`, clear parsed data. **No LLM call.** Previous file is deleted (erasure stays complete).
- **Apply** (`POST /api/me/applications {job_id}`): requires verified email, a CV, consent, an open job of
  an approved company, and no existing application to that job. Creates the Application (`source=platform`,
  `cv_version`), records an event, notifies the company, and queues the pipeline.
- **Pipeline** (unchanged steps): if `parse_cv_version != cv_version` → LLM parse → store profile/skills,
  set `parse_cv_version`; then evaluate against the job rubric → weighted score → benchmark → CAR → rerank →
  report. So the CV is parsed **once per CV version, on the first application that needs it**, and every
  application is scored against its own job. Then notify candidate + company.
- **Replacing the CV later** does not change existing applications' scores (they keep the `cv_version` they
  were scored on). The profile page says so. The candidate can withdraw and re-apply if a job is still open.
- **Who edits the parsed profile (decided by Ebrahim):** the **CV is the source of
  truth for scoring**. Candidates edit only contact details (name, phone, location), expected salary and
  email preferences. The AI-parsed fields (title, experience, education, skills) are shown read-only.
  To change them, the candidate re-uploads their CV (allowed at any time). That way a candidate can't inflate their own skills, and
  the score stays the AI's reading of the CV, as in v1. Companies see the profile read-only too, because
  it is shared across companies. For company-uploaded CVs (`candidates.company_id`), v1 HR verification
  works exactly as before.
  Expected salary: changing it affects **future** applications only. Each application already stores
  `salary_used`, and the CAR is not recomputed for existing applications unless they are re-scored.
- **Re-scoring after a CV change (Claude's call):** any re-run of an application (rubric rescore, HR
  re-evaluate, restart recovery) uses the candidate's **current** CV. It parses the CV first if this
  version hasn't been parsed yet, then updates `applications.cv_version`. That re-run is part of the
  application the candidate made, so it still respects "AI only on apply". The spy test asserts that
  registration and CV upload make zero LLM calls, and that apply and re-score do make them. The profile
  page tells the candidate that companies may re-score with their latest CV.
- **Withdraw (Claude's call):** new status `withdrawn` (added to `APPLICATION_STATUSES`; treated as a human
  stage so the pipeline never overwrites it). Companies see it greyed in the leaderboard and it is excluded
  from ranking. Re-applying to the same job **reuses the same row** (the unique constraint stays): it goes
  back to `received`, gets the current `cv_version`, is re-queued, and an event is logged. A finalized
  application can be withdrawn (the record stays immutable) but cannot be re-applied.
- `_dedupe` only ever merges company-private records **within the same company**; registered profiles are
  never merged.
- The anonymous portal (`POST /public/apply`, `/public/status`) is **removed**: applying needs an account.
  `GET /public/jobs` stays (public job board, approved companies' open jobs, company name added).

### 5.5 Tenant isolation (company scoping)

- One helper `company_scope()` returns the current staff user's company_id; every HR endpoint filters
  through it: jobs, applications (leaderboard, poll, recent, get, patch, bulk, reevaluate, finalize, delete,
  export), compare, candidates (list/get/put/delete/resume), reports (list/get/generate/pdf/csv/json),
  analytics (+ export), benchmark refresh, users (managers see/manage own company only), interviews.
- Object access by id outside the company returns **404** (not 403), so ids can't be probed.
- A registered candidate is visible to a company **only through an application to that company's job**;
  `GET /candidates` lists the company's applicants + its own uploaded records.
- **Organisational benchmark (FR-07)** compares against the same company's history only. Market benchmark
  stays global.
- Erasure by a company (`DELETE /candidates/:id`): for company-uploaded records, v1 behaviour; for a
  registered candidate, it removes **that company's non-finalized applications** only. The person's account
  is theirs, and finalized records stay immutable for the company.
- **Erasure vs immutability (decided by Ebrahim: erasure wins):** when a candidate deletes their
  own account (`DELETE /me`), **the legal right to erasure wins over finalization** (PDPL/GDPR). Everything
  is deleted: CV file, profile, applications (finalized ones included), reports, interviews and
  notifications. The audit log keeps only the action, the candidate id, the count and the reports' content
  hashes, with no personal data, so it can be proven that a finalized record existed and was erased lawfully.
- **Audit log (Claude's call):** `audit_logs` gains `company_id`, filled automatically by `audit()` from
  the acting user (or the entity's company for pipeline events); old rows are backfilled to the demo company.
  The admin sees everything, managers see their own company's rows, and recruiters get no access.
- **Admin on HR pages (Claude's call):** the admin is removed from every HR endpoint (`ANY`/`MANAGERS`
  become company roles). Existing tests that used the admin for HR actions are changed deliberately to use a
  company manager, and one new test asserts the admin gets 403 on candidate data.
- **Recruiter-uploaded applicants without an account (Claude's call):** no in-app notifications (they have
  no account). The company can still schedule interviews with them. If the record has an email, the invite
  and `.ics` are emailed with no confirm step, and the company marks the interview confirmed or completed
  itself. Stage-change emails go only to account holders, because a company-uploaded CV implies no consent
  to platform emails beyond being invited to interview.
- Test: a parametrised test hits every scoped endpoint as company B with company A's ids and expects 404 /
  empty lists.

### 5.6 Notifications and email

- `services/notify.py`: `notify(user_ids, type, title, body, link, email=True, ics=None)` writes
  `notifications` rows and, if `email` and the user's `notify_email`, an `email_outbox` row, then hands
  sending to the existing background executor. Never raises into the caller.
- `services/mailer.py`: SMTP via `smtplib` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_TLS`, `MAIL_FROM`, `APP_BASE_URL` for links). Not configured → status `logged` (visible in the
  admin Email Outbox page, which is how the demo shows the emails). Plain-text + simple HTML template.
- Triggers:

| Event | Candidate | Company staff (all managers + recruiters of the company) |
|---|---|---|
| Applied | "Application received" | "New applicant for {job}" |
| AI evaluation finished | "Your application is under review" | "{name} scored {score} — {recommendation}" |
| Evaluation failed (unreadable CV) | "We couldn't read your CV" | in-app only |
| Stage → shortlisted / hold / rejected / hired | matching message | — |
| Interview scheduled / rescheduled / cancelled | email with details + `.ics` | — |
| Candidate confirms / requests new time | — | "{name} confirmed / asked to reschedule" |
| Company approved / suspended | — | to company managers |
| Verify email / reset password | to the user | to the user |

- Bulk status changes send one notification per candidate. Re-scoring (rubric change) does **not** re-notify
  the candidate unless their stage changes.
- Frontend: bell with unread count in the header (polls `/api/notifications/unread-count` every 30 s), a
  notifications page, mark-read / mark-all-read. Candidates can turn email off in their profile (in-app stays).

### 5.7 Interviews

- Company staff schedule from the leaderboard drawer or candidate page: date + time (entered in the browser's
  local time, stored UTC), duration, mode (on-site / online / phone), location or link, interviewers, notes.
- Allowed when the application is evaluated / shortlisted / hold / interview (not rejected/hired/failed).
  Scheduling moves the application to **interview** (v1 human stage; the pipeline already never overwrites it).
- Candidate gets an in-app invite and email with an `.ics` calendar file; on their tracker they can
  **Confirm** or **Request another time** (with a message). Company is notified.
- Company can reschedule (status back to `scheduled`, candidate re-notified), cancel, or mark completed.
- A company "Interviews" page lists upcoming/past interviews for the company.

### 5.8 What each side sees

**Candidate application view:** job, company, applied date, stage timeline (Received → AI Screening →
Under Review → Shortlisted → Interview → Offer, or Not selected), **their suitability score, tier,
criterion breakdown, strengths, gaps, summary**, interview card. **Not shown:** rank, batch size, CAR,
salary used, recommendation label, HR notes, interview questions, benchmark of others.

**Candidate analytics (`/me`):** profile completeness %, applications by stage, score per application
(bar), average score, most frequent gaps across applications, their skills vs market prevalence for the
titles they applied to (from the existing market benchmark table), upcoming interviews.

**Company analytics:** the v1 dashboard (distribution, funnel, skills heatmap, CAR frontier, batch
comparison, SLA) scoped to the company, plus applicants per week and upcoming interviews.

**Company applicant view:** the v1 leaderboard, candidate and report pages, now also showing "Fit for this
job: Recommended / Consider / Not recommended" prominently (the existing `recommendation`), and the
interview panel.

**Ranking (kept exactly as v1, FR-05):** every job's applicants are ranked by suitability score
(descending), with ties broken by the lower cost-to-ability ratio (`scoring.rerank_job`). The ranking is
recomputed whenever an application in that job is evaluated, re-scored, withdrawn or deleted. Withdrawn,
failed and unscored applications get no rank. The company sees it on the Leaderboard: rank column, sort by
rank/score/CAR, filters, CSV export, rank and percentile in the report and comparison view. Rankings are
**per job inside one company**: applicants are ranked only against other applicants to the same job, and
companies never see each other's rankings. Candidates never see their rank (see the candidate view).
Test: ranking order and tie-break stay correct after the company scoping (existing ranking tests, plus
a rank test for withdrawals).

### 5.9 Frontend structure

- Public: `/login`, `/register` (candidate: name, email, password, phone, CV file, consent), `/register/company`,
  `/verify-email`, `/forgot-password`, `/reset-password`, `/careers` (public job board; Apply → login).
- Candidate shell (same design system, lighter nav): `/me` (dashboard), `/me/profile`, `/me/jobs`,
  `/me/jobs/:id`, `/me/applications`, `/me/applications/:id`, `/notifications`.
- Company shell: v1 pages + `/interviews`, `/company` (profile), `/notifications`; Users page scoped.
- Admin shell: `/admin/companies`, `/users`, `/settings`, `/admin/outbox`, audit (existing settings page).
- Route guards by role; unknown → role home.

### 5.10 API additions (all under `/api`)

`POST /auth/register/candidate` (multipart, includes CV) · `POST /auth/register/company` ·
`POST /auth/verify-email` · `POST /auth/resend-verification` · `POST /auth/forgot-password` ·
`POST /auth/reset-password` ·
`GET/PUT /me/profile` · `POST /me/cv` · `GET /me/cv` (download own) · `DELETE /me` (erase account) ·
`GET /me/jobs` · `POST /me/applications` · `GET /me/applications` · `GET /me/applications/:id` ·
`POST /me/applications/:id/withdraw` · `POST /me/interviews/:id/confirm` · `POST /me/interviews/:id/reschedule-request` ·
`GET /me/analytics` ·
`GET /notifications` · `GET /notifications/unread-count` · `POST /notifications/read` ·
`GET/PUT /company` · `GET /interviews` · `POST /applications/:id/interviews` · `PUT /interviews/:id` ·
`POST /interviews/:id/cancel` · `POST /interviews/:id/complete` ·
`GET /admin/companies` · `POST /admin/companies/:id/approve` · `POST /admin/companies/:id/suspend` ·
`GET /admin/outbox`.

### 5.11 Seed / demo data

Admin `admin@lires.bh`; two approved companies (e.g. "Gulf Tech Solutions" with manager@/recruiter@lires.bh,
and "Bahrain FinServe" with its own manager) each with jobs and evaluated applicants; one pending company;
two demo candidate accounts (`candidate@lires.bh`, with CV and applications at different stages, and one
interview). All verified, password `Lires@2026`. `SEED_DEMO` stays opt-in.

### 5.12 Testing

- Keep the 29 tests green (portal tests rewritten for account-based applying).
- New `tests/test_platform.py`: registration (both kinds), verification, reset, login routing data;
  **CV upload makes zero LLM calls** (engine spy) and **apply makes them**; parse-once-per-CV-version;
  candidate cannot see rank/CAR/questions/notes; **parametrised tenant-isolation test** across all scoped
  endpoints; pending company cannot open jobs and its jobs are not public; notifications + outbox rows for
  each trigger; SMTP failure doesn't fail the request; interview schedule → confirm → reschedule request →
  cancel; withdraw; delete-my-account erases files and rows.
- `pytest-cov` coverage report (for NFR-06 in Chapter 6).
- Frontend: `tsc` + build; browser smoke test of both journeys.

### 5.13 Extended goals (Phase 2 — Future Work in the report, not built now)

Phase 1 is §5.1–5.12. Phase 2 adds the following on top of it. Every external service sits behind a provider
adapter and works in a **demo mode with no account** (messages are written to the outbox), the same way
email does. Real sending needs only keys in `.env`.

| Goal | What gets built | Needs from Ebrahim for real use |
|---|---|---|
| **Messaging** | `conversations` (one per application) + `messages` tables; chat panel on the candidate's application page and in the company's leaderboard drawer; unread badges; new message → in-app + email notification (throttled: at most one email per conversation per 15 min). Company-uploaded applicants without an account can't chat. Messages are erased with the account. | nothing |
| **English + Arabic UI** | `react-i18next` with `en`/`ar` resource files for all UI text; language switch in the header, saved on the user (`users.locale`); `dir="rtl"` layout with Tailwind logical properties; emails sent in the recipient's language. The AI evaluation text itself stays English (domain requirement in §3.3.3). | nothing |
| **Calendar sync** | Level 1 (always on): the `.ics` file plus "Add to Google Calendar" and "Add to Outlook" links in the invite. Level 2 (when configured): OAuth "Connect Google Calendar / Microsoft Outlook" for company staff; scheduling, rescheduling and cancelling an interview creates, updates or deletes the event on the interviewer's calendar and invites the candidate's email. Tokens are stored encrypted. | a Google Cloud OAuth client and/or a Microsoft Entra app registration |
| **Mobile apps** | The React app becomes an installable **PWA** (manifest, service worker, offline shell, mobile layouts for both areas), plus web push for notifications. A **Capacitor** project wraps the same build into Android and iOS apps. | Android Studio to build the APK; a Mac + Apple developer account for iOS; store accounts to publish |
| **SMS / WhatsApp** | `sms` and `whatsapp` channels in `notify()` via **Twilio** (one provider for both); candidates add a phone number and choose their channels; used for interview invites, reschedules and stage changes (short text + link). | a Twilio account and keys (plus WhatsApp sender approval) |
| **Cloud-hosted AI (replaces local Ollama)** | A new `LLMProvider` layer in `llm_engine.py` with one **OpenAI-compatible** client, so OpenAI (GPT-4o / GPT-4o-mini), OpenRouter, Groq, Azure OpenAI and similar providers all work by changing `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` in `.env`. Default: OpenAI `gpt-4o-mini` with JSON-schema structured output (the same parse and evaluate schemas as today, so **scores and ranking work exactly the same way**). The heuristic fallback stays for outages, and Ollama stays as an optional "local" provider for offline development. Cloud-specific additions: timeouts, retries with backoff and a per-minute rate limit; the token usage and cost of every call stored on the evaluation (already recorded as `usage`) and summed per company on the admin page and the company billing page; a monthly spend cap that pauses AI evaluations (applications wait in the queue and the company is notified) instead of failing them. Privacy: email and phone are still redacted before the CV is sent; consent wording at registration names the AI provider as a data processor; the CV is still sent only when applying. The Phase 3 assistant uses the same provider. This matches the report's original design (GPT-4o in Chapter 3). | an API key from the chosen provider (OpenAI or OpenRouter) and a spending limit set in its dashboard |
| **Payments / subscriptions** | Company plans (Free: 2 open jobs, 50 AI evaluations/month; Pro and Business with higher limits), enforced on opening jobs and on evaluations. Checkout + webhook + billing page via **Stripe** (test mode works without a business), with a `PaymentProvider` interface so **Tap Payments** (Bahrain/GCC, BenefitPay) can be added. Invoices listed on the billing page; the admin sees subscriptions. Candidates never pay. | Stripe test keys (free); a live merchant account to take real money |

Phase 2 tests: chat access control (only that application's candidate and company); RTL rendering
smoke test; `.ics` + calendar-link content; calendar/SMS/payment adapters tested with fakes; plan limits
enforced; webhook signature checked.

### 5.14 Phase 3 (Future Work in the report, not built now)

| Goal | What gets built | Needs from Ebrahim for real use |
|---|---|---|
| **Video interviews** | A new interview mode, `video`: LIRES creates a private room per interview and both sides join from the interview card in the browser (embedded **Jitsi Meet**, which is open source and has a free public server; it can be self-hosted later). The room name is random and unguessable, and the join button works only from 15 minutes before the start time until the interview is completed. Recording is off by default (if it's ever added, consent is required). | nothing for the demo; a self-hosted Jitsi server or a paid provider (Daily/Whereby) for production privacy |
| **AI assistant for candidates** | A chat panel in the candidate area answered by the same local LLM (Ollama). It can explain jobs, the candidate's own application stages, their score breakdown, strengths and gaps, how to improve their CV, and how to use the platform. Guardrails: it works only from the candidate's own data and public job data. It never reveals rank, CAR, other candidates, HR notes or interview questions, and never promises hiring outcomes. Answers are labelled AI-generated and advisory. Conversations are rate-limited, stored with the account and erased with it. Without Ollama it falls back to an FAQ answerer. | nothing (uses the existing Ollama) |
| **Job-board syndication** | (1) Every public job page includes schema.org `JobPosting` structured data, so **Google for Jobs** can index it. (2) A public XML feed (`/feeds/jobs.xml`) in the format **Indeed** and other aggregators ingest. (3) "Share to LinkedIn" and copy-link buttons for companies. (4) A per-job "Syndicate" switch, so companies choose which jobs appear in feeds. Posting directly through LinkedIn's API requires LinkedIn partner approval, so the LinkedIn route is the share flow. | a public domain for Google/Indeed to crawl; LinkedIn partner approval for direct API posting (optional) |

Phase 3 tests: video room access is only for that interview's candidate and company, and only inside the
time window; the assistant's context builder never includes another candidate's data, rank, CAR, notes or
questions (unit tests on the prompt context, plus refusal tests); structured data and the XML feed contain
only syndicated, open jobs of approved companies.

## 6. Left to the builder

File/module layout inside the existing structure, component breakdown, exact copy of emails and UI text,
chart choices on the candidate dashboard, index choices, polling intervals beyond the 30 s bell.

## 7. After the code (separate phase)

Report update for CSC426: new FRs (registration, profile/CV, apply, tracking, notifications, interviews,
multi-company), FR-11 roles, updated Use Case / ERD / Class / Sequence / Activity diagrams + DFD,
Chapter 5 rewritten to the real stack, Chapter 6 (testing, results, discussion — using this test suite and
coverage), Chapter 7, title page, numbered citations, Times New Roman formatting.
