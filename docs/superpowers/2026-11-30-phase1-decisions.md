# LIRES v2 Phase 1 — decisions made during implementation

Every call the implementer made on Ebrahim's behalf (from the execution ledger), and the review findings deferred to him.

## Rulings
- Pre-flight: Task3 consumes Task4 mailer + Task5 store_cv — Ruling: implement Task 4 before Task 3, and store_cv (Task5 helper) inside Task 3 — plan's ordering note allows it — cost if wrong: none.
- Pre-flight: Task7 adds Interview.sequence after Task1 model — Ruling: add sequence in Task 1 model + migration directly — avoids a second migration step — none.
- Task 1: Ruling: seeded candidate account named 'Yousef Al-Mansoori' instead of plan's 'Ahmed Salman' — a company-uploaded synthetic 'Ahmed Salman' already exists and two people with one name would confuse the demo — cost if wrong: rename only.
- Task 1: Ruling: services/events.py (Task 6) created in Task 1 — seed records timeline events — none.
- Task 1: Ruling: Interview.sequence added in Task 1 (pre-flight) — none.
- Task 2: Ruling: finalized applications can no longer be deleted by anyone through the staff API (v1: admin only; v2 admin has no HR access) — NFR-08 immutability; only the candidate's own erasure removes them — cost if wrong: add an admin-only endpoint.
- Task 2: Ruling: settings row_counts shown to the admin only — platform totals leak across companies — cost: none.
- Task 2: Ruling: public job board approved-only filter done in Task 2 (needed by suspended test) — none.
- Task 2: Ruling: interview isolation rows pass trivially until Task 7 adds the routes — rerun in Task 7.
- Task 4+3: Ruling: Tasks 4 and 3 committed together — test_smtp_failure_does_not_break_request uses Task 3's forgot-password endpoint — none.
- Task 3: Ruling: store_cv lives in services/cv.py (not api/me.py) — shared by registration and /me/cv without an api->api import — none.
- Task 3: Ruling: a successful password reset also marks the email verified — the user proved inbox ownership — low.
- Task 3: Ruling: a job is checked for publish rights only when the request sets status=open — v1 default create status is open, so pending companies must send draft — the frontend sends draft for pending companies.
- Task 5: Ruling: plan test expected cand.parse_cv_version == 1 after a mid-run CV replacement; store_cv correctly clears it (new CV unparsed), so the test asserts None — spec §5.4 (parsed profile describes the current CV) — none.
- Task 5+6: Ruling: Tasks 5 and 6 committed together — both build api/me.py and share fixtures — none.
- Task 6: Ruling: the 'processing' timeline event is recorded once per application (first evaluation only), not on every claim — re-scores would otherwise repeat 'AI screening' on the candidate's timeline — low.
- Task 6: Ruling: staff cannot set status received/processing via PATCH/bulk (400) — those are pipeline states — low.
- Task 7: Ruling: staff 'confirm' endpoint refuses registered candidates (409) — they confirm themselves — none.
- Task 7: Ruling: rescheduling clears the candidate's previous response message — it referred to the old time — low.
- Task 8: Ruling: Task 8 tests in new file test_platform_companies.py instead of appending to two files — clearer grouping — none.
- Task 9-11: Ruling: frontend Tasks 9, 10, 11 committed together — they share routing/types and were verified by one browser smoke run (Playwright + system Chrome, 14 steps, 0 console errors) — none.
- Task 9-11: Ruling: GET /benchmarks opened to the admin (global market data for the Settings page) — test test_admin_can_read_market_benchmarks_for_settings was written after the change, not before (TDD deviation, noted honestly) — low.
- Task 10: Ruling: drawer stage buttons are Offer/Shortlist/Decline (manager only); 'Interview' now opens the scheduling dialog for any staff, because scheduling sets the interview stage — spec §5.7 — low.
- Task 12: Ruling: fixed pre-existing bug found while testing on Postgres — SQLAlchemy 2.1 maps postgresql:// to psycopg 3 (not installed); config now pins postgresql+psycopg2 — test_database_url_pins_installed_psycopg2_driver RED→GREEN — none.
- Task 12: Ruling: migrate() replaces the v1 users_role_check constraint on Postgres — v1 schema.sql rejected 'candidate' — test_v1_supabase_database_accepts_candidate_accounts RED→GREEN — none.
- Task 12: Ruling: added an all-methods JSON 404 for unknown /api routes — with the frontend built, the SPA GET catch-all turned POST /api/public/apply into 405 — test_portal_endpoints_removed RED (with dist) → GREEN — none.
- Task 12: Ruling: test harness gives each test app its own Postgres database (TEST_PG_SERVER) — shared DB let fixtures drop each other's tables — test-only — none.
- Final: Ruling: reviewer Minor "open redirect on login (next=//evil.com)" re-graded to Important by effect, then not reproduced in a real browser (React Router keeps //host paths in-app; user lands on /me) — no code change — cost if wrong: a crafted link could bounce a signed-in user off-site.
- Final: Ruling: declined-to-judge list accepted as stated (current-CV downloads/re-scores per §5.4; global benchmark refresh; uploaded record not erased by candidate erasure per §5.5; v1 stage-vs-processing behaviour; DST-skipped local times) — all match the spec or pre-existing v1 behaviour — low.
- Final: Ruling: post-fix browser smoke failed 1 of 3 runs (interview panel not shown right after scheduling — two overlapping list fetches); fixed by using the saved interview from the POST/PUT response and a latest-request guard — 3/3 runs green afterwards — none.

## Final review fixes
- Final: fixed I1 CV replaced during LLM parse stored old profile onto new CV — test_cv_replaced_during_parse_does_not_attach_old_profile_to_new_cv RED→GREEN, suite 119/119 (+1 skipped), Postgres 120/120
- Final: fixed I2 withdrawn applications re-scored (new CV sent to AI) — test_withdrawn_application_is_never_rescored RED→GREEN (test corrected to assert on CV text, re-verified RED without fix), suite green
- Final: fixed I3 erasure left staff notifications/outbox naming the candidate — notifications gained related_entity/related_id — test_erasure_removes_candidate_from_other_users_notifications_and_outbox RED→GREEN, suite green
- Final: fixed I4 email shared the AI pipeline workers — separate mail_executor — test_email_delivery_does_not_share_the_ai_pipeline_workers RED→GREEN, suite green

## Deferred minor findings (not fixed — your call)
- withdrawal committed in the milliseconds before a pipeline run finishes can be overwritten (status evaluated, timeline says Withdrawn)
- two simultaneous sign-ups with the same email → 500 instead of 409 (file cleaned up)
- migrated SQLite DBs lack the UNIQUE index on candidates.user_id (model/schema.sql have it)
- candidates can confirm an interview whose time has passed
- /settings shows company staff the platform-wide last-evaluation timestamp

## Verification
- Backend: 119 passed + 1 skipped on SQLite; 120 passed on PostgreSQL 16 (TEST_PG_SERVER); statement coverage 86 %.
- Frontend: `tsc -b` + `vite build` clean; Playwright browser journey (register → verify → apply → ranked → interview → confirm → isolation → 24-page role sweep) 3/3 runs green, 0 console errors.
