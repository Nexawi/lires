# LIRES — LLM-Based Intelligent Recruitment Evaluation System

Full implementation of the CSC 425/426 graduation project (Applied Science University, supervisor Prof. Hilal Al-Bayatti), built from the project report (Chapters 1–5) and the Stitch "Executive Precision" UI designs.

| Layer (Report §5.1) | Technology |
|---|---|
| Presentation | React 18 + TypeScript + Vite, Tailwind (Stitch design tokens), Recharts, Axios |
| Application | Python 3.11+ · Flask 3 · SQLAlchemy ORM · JWT auth · pdfplumber / python-docx · reportlab |
| LLM engine | **Ollama** running Llama 3 (`llama3.1:8b` by default) with JSON-schema structured output |
| Data | **Supabase PostgreSQL** (JSONB columns + RLS script); SQLite fallback for local dev |
| Market API | RapidAPI JSearch salary estimates (optional) → bundled GCC reference dataset otherwise |

---

## 1. Quick start (local development)

**Prerequisites:** Python 3.11+, Node 20+, and (for real LLM scoring) [Ollama](https://ollama.com/download).

```bash
# 1) LLM — optional but recommended
ollama pull llama3.1:8b          # ~4.7 GB; keep `ollama serve` running (port 11434)

# 2) Backend
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy ..\.env.example .env        # macOS/Linux: cp ../.env.example .env   (edit as needed)
flask --app wsgi seed            # demo users, 3 jobs, 25 evaluated synthetic resumes (local demo only)
flask --app wsgi run --port 5000

# 3) Frontend (new terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173  (proxies /api → :5000)
```

Production-style single server: `cd frontend && npm run build`, then Flask serves the built app at **http://localhost:5000**.

### Demo accounts (password `Lires@2026`)

| Role | Email | Can do |
|---|---|---|
| HR Manager | manager@lires.bh | jobs, rubrics, comparisons, reports, stage decisions, analytics |
| HR Recruiter | recruiter@lires.bh | upload resumes, view rankings, generate/export reports |
| System Admin | admin@lires.bh | everything + users, roles, settings, audit log |

Public pages (no login): **/careers** (applicant portal) and **/careers/status** (application tracker).
Sample resumes for testing upload are in `samples/`.

## 2. Docker (everything incl. Ollama)

```bash
cp .env.example .env             # set ADMIN_EMAIL + ADMIN_PASSWORD (first admin), optionally DATABASE_URL
docker compose up --build        # → http://localhost:5000
# demo data instead:  SEED_DEMO=true docker compose up --build   (well-known demo passwords — local only)
```
The JWT secret is generated once and stored on the data volume; set `SECRET_KEY` (32+ chars) to manage it yourself.
The `ollama-pull` job downloads the model on first run (several minutes). Until it finishes, LIRES keeps working with the deterministic fallback engine and switches to Ollama automatically.

## 3. Connecting Supabase

1. Supabase → **Project Settings → Database → Connection string → URI** (pooler, port 6543).
2. Put it in `backend/.env` as `DATABASE_URL=postgresql://postgres.<ref>:<password>@…:6543/postgres`.
3. In the Supabase **SQL editor**, run `supabase/schema.sql` — creates the tables (the API also auto-creates them) and enables **Row Level Security**, so the public anon key cannot read candidate data.
4. Optional resume storage: create a private bucket `resumes` and set `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`. Files are kept locally *and* in the bucket; the bucket object path is stored in `candidates.storage_object` and both copies are deleted on erasure.
5. `flask --app wsgi seed` then start the server. **Settings & Supabase Sync** shows the live connection, table row counts and last sync.

## 4. How the requirements map to the code

| Requirement | Implementation |
|---|---|
| FR-01 Resume upload (PDF/DOCX, 50/batch) | `api/applications.py::upload` — extension, size and magic-byte validation; background worker pool |
| FR-02 LLM resume parsing | `services/llm_engine.py::parse_resume` — Ollama JSON-schema output, validated & canonicalised; email/phone redacted before prompting |
| FR-03 Job descriptions & criteria | `api/jobs.py` — rubric validation (weights = 100 %), lock/unlock, suggest-from-description |
| FR-04 Suitability score 0–100 | LLM scores each criterion with evidence → `services/scoring.py::weighted_score` applies weights on the backend |
| FR-05 Ranking | `rerank_job` — score desc, ties by lower cost-to-ability |
| FR-06/07/08 Local · Org · Market benchmark | `services/benchmark.py::multi_level` + `MarketBenchmarkService` (`fetch_from_api`, `refresh_data`, cache + rate limit) |
| FR-09 Report incl. **Cost-to-Ability Ratio** | `LLMEngine.compute_cost_to_ability_ratio` = expected salary (BHD) ÷ score; market P50 used when the resume has no salary; `services/reports.py` |
| FR-10 Dashboard | `services/analytics.py` — distribution, funnel, skills heatmap vs market, CAR frontier, job-batch comparison |
| FR-11 RBAC | JWT + `@roles(...)` decorator on every endpoint (server-side, not just hidden buttons) |
| FR-12 PDF/CSV export | reportlab PDF dossier; CSV for leaderboard, comparison, report, dashboard |
| NFR-01 ≤10 s / resume | processing time recorded per application and shown on the dashboard SLA card |
| NFR-08 Immutability & audit | `finalize` locks an evaluation (SHA-256 content hash); `audit_logs` records every sensitive action |
| NFR-09 PDPL / GDPR | consent on the applicant portal, right-to-erasure endpoint (`DELETE /api/candidates/<id>`) |
| Domain: advisory only | recommendation labels + disclaimer on every report; humans set hiring stages |

### ERD → tables
`users`, `job_postings`, `candidates`, `applications`, `evaluation_reports`, `skill_profiles`, `market_benchmarks` (Report Table 8) + `audit_logs`, `system_settings`.

### LLM fallback
If Ollama is unreachable, a deterministic engine (keyword + semantic-implication rules, experience/education extraction) produces the same JSON structure so the pipeline never stops. The active engine is shown in the header and stored on every evaluation. Disable with `LLM_FALLBACK=false`.

## 5. Tests

```bash
cd backend && pytest -q        # 29 tests: 10 end-to-end API tests + 19 regression tests from the code review
```
See `docs/CODE_REVIEW.md` for the review findings and how each was fixed.

## 6. Project structure

```
backend/
  app/__init__.py          Flask app factory, SPA hosting, error handling
  app/models.py            SQLAlchemy models (ERD)
  app/api/                 auth+users, jobs, applications (+compare, candidates), reports, system, public
  app/services/            llm_engine, pipeline, scoring, benchmark, reports, analytics, text_extraction, storage, audit
  app/seed.py              demo data + CLI (seed, make-samples, create-admin)
  tests/test_api.py
frontend/src/
  pages/                   13 screens from the Stitch designs (login, analytics, jobs, rubrics, upload,
                           leaderboard, candidate verification, benchmark, reports, report dossier,
                           settings, users, careers, status)
  components/              Shell (header / nav / engine strip), UI kit
supabase/schema.sql        tables + Row Level Security
docker-compose.yml         api + ollama + model pull
```

## 7. Main API endpoints (`/api`)

`POST /auth/login` · `GET /jobs` · `POST /jobs` · `PUT /jobs/:id` · `POST /jobs/:id/rescore` ·
`POST /applications/upload` · `GET /applications?job_id=&min_score=&max_car=&q=` · `GET /applications/:id` ·
`PATCH /applications/:id` · `POST /applications/:id/finalize` · `GET /compare?ids=` · `PUT /candidates/:id` ·
`DELETE /candidates/:id` · `GET /reports` · `GET /reports/:id/pdf` · `GET /analytics?job_id=` ·
`GET /settings` · `GET /engine-status` · `POST /settings/test-llm` · `GET /audit` · `GET /public/jobs` · `POST /public/apply` · `POST /public/status`

Hiring stages are never changed by the pipeline: re-scoring parks a human decision in `hold_status` and restores it.
