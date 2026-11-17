# LIRES — Code Review & Fixes (v1 → v1.1)

Process: superpowers *requesting-code-review* — an independent reviewer agent reviewed the whole repository
against `docs/REQUIREMENTS.md`, then every confirmed finding was reproduced with a failing test
(`backend/tests/test_review_regressions.py`) before it was fixed (test-driven).

**Result:** 29 / 29 backend tests pass (10 original + 19 regression tests). Frontend type-checks and builds.
Browser smoke test (login, upload, live queue, applicant portal, status tracker, all 13 screens) shows no console errors.

## Critical

| # | Finding | Fix |
|---|---|---|
| C1 | Re-scoring / re-evaluating reset human hiring stages (interview, rejected…) to "Under Review" | New `hold_status` column. `pipeline.claim()` parks the human stage, and the pipeline always restores it, including when a re-run fails |
| C2a | Same-email merge (`_dedupe`) cascade-deleted the merged person's skills | Skills are re-parented through the relationship (`s.candidate = other`), so the delete-orphan cascade can't touch them |
| C2b | An anonymous portal submission could overwrite an existing (even HR-verified) profile by reusing their email | Portal submissions are never auto-merged. They are flagged with `possible_duplicate_of` for HR. Verified profiles are never overwritten. Emails are compared case-insensitively |
| C2c | Duplicate and merged resumes left orphan files and PII behind | Superseded files are deleted. Rejected duplicates are stripped of resume, text and parsed data |

## Important

| # | Finding | Fix |
|---|---|---|
| I1 | Resume/LLM text went into reportlab markup unescaped, so PDF export crashed (and `<img>` could read files) | Every dynamic value is escaped. A Unicode TTF is used when available, with optional Arabic shaping. Download headers use an ASCII name plus `filename*=UTF-8''…` |
| I2 | Arabic file names were rejected ("content does not match extension") | Files are stored as `<random>.<ext>`, with the extension taken from the original name. The original name is kept for display |
| I3 | Built-in JWT secret, and demo admin seeded by default in Docker | Random secret generated once (`instance/secret.key` / `SECRET_FILE`). Placeholder values are refused. `SEED_DEMO` is opt-in. New `bootstrap-admin` CLI uses `ADMIN_EMAIL`/`ADMIN_PASSWORD`. `wsgi.py` debug is off by default and binds to localhost |
| I4 | Erasure missed the Supabase Storage copy | `storage_object` column. `delete_file()` removes the local and bucket copies (erase, job delete, dedupe) |
| I5 | Column sizes not enforced (Postgres DataError), and `str(exc)` leaked resume PII into errors | `cut()` truncates to column sizes everywhere. Pipeline errors now store only the exception class |
| I6 | The same application could be processed twice at once; concurrent reranks could interleave | Atomic compare-and-set `claim()` before queueing (409 if already processing). Per-job lock in `rerank_job` |
| I7 | Portal accepted negative or absurd salaries, which corrupted the cost-to-ability ranking | Salary validated to 150–20,000 BHD (portal and profile edits) |
| I8 | A manager could force-delete a job with finalized evaluations | `?force=1` is admin-only. Candidates who exist only in that job are erased with their files |

## Previously suspected (implementer), confirmed by reviewer

- Portal applicant's typed name was overwritten by the parser: identity fields are kept for portal submissions.
- No abuse protection on public endpoints: in-process sliding-window limiter on `/public/apply` (10 per 10 min per IP), `/public/status` and `/auth/login` (10 per 5 min per IP+email). `X-Forwarded-For` is only trusted with `TRUST_PROXY=true`.
- Applications stuck in "processing" after a restart: `recover_stuck()` re-queues them at startup.
- Shared `last_usage` on the Ollama client (wrong token counts with concurrent workers): `chat_json()` returns `(data, usage)` per call.

## Minor (fixed)

- Tracking codes went from 24 to 40 bits.
- CSV formula injection: text cells starting with `= + - @` are neutralised.
- Login timing equalised for unknown emails.
- Bad query or body values now return 400, not 500 (`qint`/`qfloat`). Job status, threshold, salary range and education are validated. `"false"` is no longer truthy in settings.
- Skill proficiency 0 is no longer turned into 60, and skill order is preserved.
- Unknown `/api/*` routes return a JSON 404 instead of the SPA HTML.
- `/public/status` accepts POST, so the applicant's email stays out of URLs and logs.
- Request size limit now fits a full 50 × 10 MB batch.
- Recruiters no longer see the DB host, Ollama URL or upload path.
- The header uses a cached `/engine-status` endpoint, and the app shell is a persistent layout route, so it no longer reloads on every page.
- Reports show a content-hash verification badge (`integrity_ok`).
- Frontend:
  - The leaderboard shows an empty state when there are no jobs.
  - The drawer and selection reset when you switch batch.
  - Upload can't target a closed job.
  - Polling survives network blips.
  - Download errors show the server's message.
- Additive startup migration for databases created by v1; `supabase/schema.sql` has matching `ALTER … IF NOT EXISTS`.

## Declined / out of scope (reviewer's list, accepted as-is)

- NFR-01 timing with real Ollama depends on hardware (measured per application and shown on the dashboard).
- Prompt injection inside resumes: the output is advisory, and the backend clamps and re-weights all scores.
- Consent for recruiter-uploaded resumes is a business-process matter.
- JWT in `localStorage`: acceptable for this project; React escapes output.
- Heuristic parser quality: it is the fallback by design.
- GCC salary dataset accuracy: domain data.
- Single gunicorn worker with an in-process pool: right-sized for the project. The rate limiter is per process by design.

## Still recommended

Run the suite once against a real Postgres/Supabase database (`DATABASE_URL=… pytest -q`) before the demo,
because SQLite does not enforce column sizes or foreign keys.
