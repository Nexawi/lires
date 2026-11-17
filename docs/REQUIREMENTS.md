# LIRES requirements (from project report Chapters 3–5)

Stack: React 18 frontend, Python (Flask chosen) REST backend, Supabase PostgreSQL (SQLite dev fallback),
LLM via Ollama (Llama 3) — user chose Ollama — with deterministic fallback when Ollama is unreachable.

Functional
- FR-01 Upload PDF/DOCX resumes, batch up to 50 files.
- FR-02 LLM parsing of resumes into structured data (personal details, education, experience, skills, certs).
- FR-03 HR Managers create/edit/store job descriptions with evaluation criteria (rubrics).
- FR-04 Quantified suitability score 0–100 per candidate per job via semantic LLM comparison; backend applies weights consistently.
- FR-05 Rank candidates per job by score (desc).
- FR-06 Side-by-side comparison within a job batch (local).
- FR-07 Compare a candidate across the organisation's history (organisational).
- FR-08 Market benchmarking via third-party API (cached, rate-limited).
- FR-09 Evaluation report: strengths, skill gaps, cost-to-ability ratio = expected salary (BHD) / suitability score; market salary when resume has none.
- FR-10 Dashboard: score distribution, skill heatmap, hiring funnel.
- FR-11 RBAC: HR Manager, Recruiter, System Admin — enforced server-side.
- FR-12 Export reports/comparisons as PDF and CSV.

Non-functional
- NFR-01 ≤10 s per resume; 50 resumes ≤5 min.  NFR-04 security (RBAC, TLS in deployment).
- NFR-06 maintainability/tests.  NFR-07 Docker.  NFR-08 finalized evaluations immutable; audit trail with user + timestamp.
- NFR-09 PDPL/GDPR: consent, right to deletion.

Domain: advisory only (no automatic hiring decisions); every job has a rubric; third-party calls cached + rate-limited;
send only minimum candidate data to the LLM; never leak resume contents/credentials in errors.

UI: 12 Stitch screens (dark "Executive Precision" design) — login, analytics, job postings, rubrics, upload,
leaderboard, parsed-profile verification, multi-level benchmark comparison, evaluation report, settings & Supabase sync,
user management, applicant submission portal, application status tracker.
