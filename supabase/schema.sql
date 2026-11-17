-- =====================================================================================
-- LIRES — Supabase (PostgreSQL 15) schema
-- Mirrors backend/app/models.py (ERD, Report §4.2 / Table 8 + audit & settings tables).
-- The Flask backend also creates these tables automatically on first start
-- (db.create_all), so running this script is optional — but it is the place where
-- Row Level Security is configured (Report §5.2.8).
--
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- =====================================================================================

create table if not exists users (
  user_id        serial primary key,
  name           varchar(120) not null,
  email          varchar(160) not null unique,
  password_hash  varchar(255) not null,
  role           varchar(20)  not null default 'recruiter' check (role in ('admin','manager','recruiter')),
  title          varchar(120),
  department     varchar(120),
  is_active      boolean not null default true,
  last_login     timestamp,
  created_at     timestamp not null default now()
);

create table if not exists job_postings (
  job_id          serial primary key,
  code            varchar(40) not null unique,
  title           varchar(160) not null,
  department      varchar(120),
  location        varchar(120) default 'Manama, Bahrain',
  employment_type varchar(40) default 'Full-time',
  description     text default '',
  requirements    text default '',
  criteria_json   jsonb not null default '[]'::jsonb,
  min_experience  double precision default 0,
  education_level varchar(40) default 'bachelor',
  salary_min      double precision,
  salary_max      double precision,
  threshold       double precision default 75,
  status          varchar(20) default 'open' check (status in ('draft','open','closed')),
  rubric_locked   boolean default false,
  created_by      integer references users(user_id),
  created_at      timestamp not null default now(),
  updated_at      timestamp default now()
);

create table if not exists candidates (
  candidate_id      serial primary key,
  name              varchar(160) not null default 'Unknown Candidate',
  email             varchar(160),
  phone             varchar(60),
  location          varchar(120),
  current_title     varchar(160),
  years_experience  double precision,
  education         varchar(200),
  expected_salary   double precision,           -- BHD / month
  resume_path       varchar(400),               -- local path or supabase://bucket/object
  resume_filename   varchar(255),
  storage_object    varchar(400),               -- supabase://bucket/object copy (deleted on erasure)
  resume_text       text,
  parsed_data_json  jsonb default '{}'::jsonb,  -- LLM structured output
  verified          boolean default false,
  consent           boolean default true,       -- PDPL / GDPR
  created_at        timestamp not null default now()
);
create index if not exists ix_candidates_email on candidates(email);

create table if not exists applications (
  application_id        serial primary key,
  candidate_id          integer not null references candidates(candidate_id) on delete cascade,
  job_id                integer not null references job_postings(job_id) on delete cascade,
  suitability_score     double precision check (suitability_score between 0 and 100),
  cost_to_ability_ratio double precision,       -- expected salary (BHD) / suitability score
  salary_used           double precision,
  salary_source         varchar(20),            -- resume | market
  rank                  integer,
  status                varchar(20) not null default 'received',
  hold_status           varchar(20),            -- human stage parked during re-evaluation
  stage_note            varchar(255),
  evaluation_json       jsonb default '{}'::jsonb,
  engine                varchar(60),
  processing_ms         integer,
  error                 text,
  notes                 text,
  finalized             boolean default false,  -- NFR-08 immutability
  source                varchar(20) default 'recruiter',
  tracking_code         varchar(20) unique,
  uploaded_by           integer references users(user_id),
  submitted_at          timestamp not null default now(),
  evaluated_at          timestamp,
  constraint uq_candidate_job unique (candidate_id, job_id)
);

create table if not exists evaluation_reports (
  report_id       serial primary key,
  application_id  integer not null unique references applications(application_id) on delete cascade,
  report_json     jsonb not null default '{}'::jsonb,
  content_hash    varchar(64),
  generated_at    timestamp not null default now(),
  generated_by    integer references users(user_id)
);

create table if not exists skill_profiles (
  skill_id           serial primary key,
  candidate_id       integer not null references candidates(candidate_id) on delete cascade,
  skill_name         varchar(120) not null,
  proficiency_level  double precision default 50,
  years              double precision,
  source             varchar(30) default 'llm'
);

create table if not exists market_benchmarks (
  benchmark_id      serial primary key,
  job_title         varchar(160) not null,
  skill_name        varchar(120),
  market_avg_score  double precision,
  avg_salary        double precision,
  p25_salary        double precision,
  p75_salary        double precision,
  prevalence        double precision,
  source_api        varchar(80) default 'LIRES GCC Reference Dataset',
  fetched_at        timestamp not null default now()
);
create index if not exists ix_market_benchmarks_job_title on market_benchmarks(job_title);
create index if not exists ix_market_benchmarks_skill on market_benchmarks(skill_name);

create table if not exists audit_logs (
  audit_id    serial primary key,
  user_id     integer references users(user_id) on delete set null,
  action      varchar(60) not null,
  entity      varchar(40),
  entity_id   integer,
  details     jsonb default '{}'::jsonb,
  created_at  timestamp not null default now()
);
create index if not exists ix_audit_logs_created_at on audit_logs(created_at);

create table if not exists system_settings (
  key         varchar(60) primary key,
  value       jsonb,
  updated_at  timestamp default now()
);

-- -------------------------------------------------------------------------------------
-- Row Level Security
-- The Python backend connects with the database owner role (DATABASE_URL), which bypasses
-- RLS, and enforces RBAC itself. Enabling RLS with NO policies for the `anon` and
-- `authenticated` roles means the public Supabase REST/anon key can read nothing —
-- candidate personal data is only reachable through the authenticated LIRES API.
-- -------------------------------------------------------------------------------------
alter table users              enable row level security;
alter table job_postings       enable row level security;
alter table candidates         enable row level security;
alter table applications       enable row level security;
alter table evaluation_reports enable row level security;
alter table skill_profiles     enable row level security;
alter table market_benchmarks  enable row level security;
alter table audit_logs         enable row level security;
alter table system_settings    enable row level security;

-- Optional: expose only OPEN job postings (no rubric internals) to the public anon key.
drop policy if exists "public can read open jobs" on job_postings;
create policy "public can read open jobs" on job_postings
  for select to anon using (status = 'open');

-- Audit log is append-only for everyone except the owner role (NFR-08).
revoke update, delete on audit_logs from anon, authenticated;

-- Storage bucket for resumes (private). Create once:
-- insert into storage.buckets (id, name, public) values ('resumes', 'resumes', false) on conflict do nothing;

-- Upgrading a database created by v1:
alter table applications add column if not exists hold_status varchar(20);
alter table candidates   add column if not exists storage_object varchar(400);
