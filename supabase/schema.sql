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
  role           varchar(20)  not null default 'recruiter' check (role in ('admin','manager','recruiter','candidate')),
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

-- (The public "open jobs" policy is defined in the v2 section below: open jobs of approved companies only.)

-- Audit log is append-only for everyone except the owner role (NFR-08).
revoke update, delete on audit_logs from anon, authenticated;

-- Storage bucket for resumes (private). Create once:
-- insert into storage.buckets (id, name, public) values ('resumes', 'resumes', false) on conflict do nothing;

-- Upgrading a database created by v1:
alter table applications add column if not exists hold_status varchar(20);
alter table candidates   add column if not exists storage_object varchar(400);


-- =====================================================================================
-- v2 — multi-company platform (candidate accounts, companies, notifications, interviews)
-- Idempotent: safe on a fresh database and on one created by v1. The Flask app performs the same
-- upgrade automatically (backend/app/migrations.py), including attaching v1 data to "LIRES Demo Company".
-- =====================================================================================
create table if not exists companies (
  company_id   serial primary key,
  name         varchar(160) not null unique,
  industry     varchar(120),
  website      varchar(255),
  location     varchar(120),
  size         varchar(40),
  description  text,
  logo_url     varchar(400),
  status       varchar(20) not null default 'pending' check (status in ('pending','approved','suspended')),
  created_at   timestamp not null default now(),
  approved_at  timestamp,
  approved_by  integer references users(user_id)
);

-- candidates may now register themselves
alter table users drop constraint if exists users_role_check;
alter table users add constraint users_role_check check (role in ('admin','manager','recruiter','candidate'));

alter table users        add column if not exists company_id     integer references companies(company_id);
alter table users        add column if not exists email_verified boolean not null default false;
alter table users        add column if not exists phone          varchar(60);
alter table users        add column if not exists notify_email   boolean not null default true;
alter table job_postings add column if not exists company_id     integer references companies(company_id);
alter table candidates   add column if not exists user_id        integer unique references users(user_id) on delete cascade;
alter table candidates   add column if not exists company_id     integer references companies(company_id);
alter table candidates   add column if not exists cv_version     integer not null default 0;
alter table candidates   add column if not exists parse_cv_version integer;
alter table candidates   add column if not exists cv_uploaded_at timestamp;
alter table candidates   add column if not exists parsed_at      timestamp;
alter table applications add column if not exists cv_version     integer;
alter table audit_logs   add column if not exists company_id     integer references companies(company_id) on delete set null;
create index if not exists ix_users_company_id        on users(company_id);
create index if not exists ix_job_postings_company_id on job_postings(company_id);
create index if not exists ix_candidates_company_id   on candidates(company_id);
create index if not exists ix_audit_logs_company_id   on audit_logs(company_id);

create table if not exists application_events (
  event_id        serial primary key,
  application_id  integer not null references applications(application_id) on delete cascade,
  status          varchar(20) not null,
  label           varchar(120),
  actor_user_id   integer references users(user_id) on delete set null,
  created_at      timestamp not null default now()
);
create index if not exists ix_application_events_application_id on application_events(application_id);

create table if not exists notifications (
  notification_id serial primary key,
  user_id         integer not null references users(user_id) on delete cascade,
  type            varchar(40) not null,
  title           varchar(200) not null,
  body            text,
  link            varchar(255),
  read_at         timestamp,
  created_at      timestamp not null default now()
);
create index if not exists ix_notifications_user_id on notifications(user_id);
alter table notifications add column if not exists related_entity varchar(40);
alter table notifications add column if not exists related_id     integer;

create table if not exists email_outbox (
  email_id        serial primary key,
  to_email        varchar(160) not null,
  to_user_id      integer references users(user_id) on delete set null,
  subject         varchar(255) not null,
  body_text       text not null,
  body_html       text,
  ics             text,
  status          varchar(20) not null default 'queued' check (status in ('queued','sent','failed','logged')),
  error           varchar(200),
  related_entity  varchar(40),
  related_id      integer,
  created_at      timestamp not null default now(),
  sent_at         timestamp
);
create index if not exists ix_email_outbox_to_email on email_outbox(to_email);

create table if not exists interviews (
  interview_id        serial primary key,
  application_id      integer not null references applications(application_id) on delete cascade,
  scheduled_at        timestamp not null,          -- UTC
  duration_min        integer not null default 45 check (duration_min between 15 and 480),
  mode                varchar(20) not null default 'onsite' check (mode in ('onsite','online','phone')),
  location            varchar(255),
  meeting_link        varchar(400),
  interviewers        varchar(255),
  notes_to_candidate  text,
  status              varchar(30) not null default 'scheduled'
                      check (status in ('scheduled','confirmed','reschedule_requested','cancelled','completed')),
  candidate_response  text,
  sequence            integer not null default 0,
  created_by          integer references users(user_id) on delete set null,
  created_at          timestamp not null default now(),
  updated_at          timestamp default now()
);
create index if not exists ix_interviews_application_id on interviews(application_id);

alter table companies          enable row level security;
alter table application_events enable row level security;
alter table notifications      enable row level security;
alter table email_outbox       enable row level security;
alter table interviews         enable row level security;

-- Public anon key: only OPEN jobs of APPROVED companies (no rubric internals are exposed by the API either).
drop policy if exists "public can read open jobs" on job_postings;
create policy "public can read open jobs" on job_postings
  for select to anon using (
    status = 'open' and exists (select 1 from companies c where c.company_id = job_postings.company_id and c.status = 'approved'));
