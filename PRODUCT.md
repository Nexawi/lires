# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

LIRES serves both sides of hiring with equal depth; neither side is designed as an afterthought.

- **Candidates (job seekers):** register with their CV, browse open roles from many companies, apply, and follow each application through its stages (applied, screening, interview, decision), including interview times they confirm or ask to move.
- **Company recruiters:** post and manage jobs, read AI-scored and ranked applicants per job, compare candidates side by side, open a candidate's evaluation report and CV, and schedule interviews.
- **Company managers:** everything a recruiter does, plus the job rubrics (what each job's score weighs), the company's team members and the company profile.
- **Platform admin:** approves and manages the companies on the platform and watches the outgoing email queue.

Each company sees only its own jobs, applicants and data.

## Product Purpose

LIRES (LLM-Based Intelligent Recruitment Evaluation System) shortens screening: when a candidate applies, a language model reads the CV against that job's rubric and the system produces a 0–100 suitability score, a ranked list, benchmarks and a written evaluation report, so a recruiter decides from evidence instead of reading every CV cold. Candidates get a clear, honest view of where every application stands.

Success: a recruiter can go from "new applicants" to a shortlist and scheduled interviews without leaving LIRES; a candidate always knows the status of each application and what happens next.

## Positioning

- **Cost-to-Ability Ratio** (expected salary ÷ suitability score), the project's original metric, sits beside the score so value-for-money is visible, not only fit.
- Scoring is per job and rubric-driven, with multi-level benchmarking of each candidate against the applicant pool and market data.
- The AI runs locally (Ollama, `llama3.1:8b`); CVs are not sent to an outside AI service. A rule-based backup scores CVs when the model is unavailable.

## Operating Context

- Used mainly on desktop and laptop: as an installed Windows desktop app (its own window, loading screen, light work sessions at a desk) and in laptop browsers. Phones are out of scope for now; a mobile app comes in a later phase.
- It is a university graduation project (Applied Science University, CSC 426, supervisor Prof. Hilal Al-Bayatti): it is presented live to examiners using demo accounts, alongside a written report.
- Typical sessions: a recruiter works through a job's applicants, compares a shortlist, reads reports and CVs, schedules interviews; a candidate checks applications and replies to interview invitations; a manager edits rubrics and the team; the admin reviews companies.

## Capabilities and Constraints

- The scoring system stays as it is (score, ranking, rubric weights, Cost-to-Ability Ratio).
- The AI evaluates a CV only when the candidate applies; the CV is uploaded at registration and can be replaced. The CV is the source of truth: candidates cannot edit AI-parsed fields, only upload a new CV.
- Companies keep seeing the per-job ranking. Each company's data is isolated.
- Deleting a candidate account erases everything, including finalized evaluations.
- Emails are sent for status changes and interviews (Brevo SMTP relay or the local outbox).
- The demo accounts must stay (one per role; shared demo password).
- Later phases, not built now: chat, Arabic UI, calendar sync, mobile apps, SMS/WhatsApp, payments, video interviews, a candidate AI assistant, job-board syndication, a cloud-hosted model.
- Stack: Flask + SQLAlchemy backend, React 18 + TypeScript + Vite + Tailwind frontend, Supabase PostgreSQL, Ollama; packaged for Windows with pywebview (Edge WebView2).

## Brand Commitments

- The name **LIRES** stays. Nothing visual is fixed: the logo mark, colours, fonts and layout may all be redesigned.

## Evidence on Hand

- Seeded demo data (synthetic): 3 companies, 8 users across all roles, 5 jobs, 33 applications with scores and reports (`flask seed`). It is demonstration data and must be presented as such.
- No real customers, testimonials, usage numbers or market claims exist; none may be invented.

## Product Principles

1. Evidence before opinion: every score can be opened to see why (rubric, report, CV).
2. Both sides deserve clarity: a candidate's view is as carefully made as a recruiter's.
3. Show less, show it well: the next decision first, details one step away.
4. Honest states: loading, empty, AI-unavailable and error states say plainly what is happening.
5. Private by default: candidate data stays inside the company that received it.
