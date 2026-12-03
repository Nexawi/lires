export type Role = "admin" | "manager" | "recruiter" | "candidate";

export interface CompanyBrief { company_id: number; name: string; status: "pending" | "approved" | "suspended" }

export interface Company extends CompanyBrief {
  industry?: string | null; website?: string | null; location?: string | null; size?: string | null;
  description?: string | null; logo_url?: string | null; created_at: string; approved_at?: string | null;
  staff_count?: number; job_count?: number; open_jobs?: number;
  managers?: { name: string; email: string; email_verified: boolean }[];
}

export interface User {
  user_id: number; name: string; email: string; role: Role; title?: string; department?: string;
  is_active: boolean; last_login?: string; created_at: string;
  company_id?: number | null; company?: CompanyBrief | null; email_verified: boolean; phone?: string | null;
  notify_email: boolean;
}

export interface AppNotification {
  notification_id: number; type: string; title: string; body?: string; link?: string | null; read: boolean;
  created_at: string;
}

export interface Interview {
  interview_id: number; application_id?: number; scheduled_at: string; duration_min: number;
  mode: "onsite" | "online" | "phone"; location?: string | null; meeting_link?: string | null;
  interviewers?: string | null; notes_to_candidate?: string | null;
  status: "scheduled" | "confirmed" | "reschedule_requested" | "cancelled" | "completed";
  candidate_response?: string | null; can_respond?: boolean; candidate_name?: string; candidate_registered?: boolean;
  job_title?: string; job_code?: string; company_name?: string; updated_at?: string;
}

export interface TimelineEvent { status: string; label: string; at: string }

export interface CandidateApplication {
  application_id: number; status: string; stage_label: string; submitted_at: string; evaluated_at?: string | null;
  cv_version?: number | null; score: number | null; tier?: string | null; timeline: TimelineEvent[];
  interviews: Interview[]; active_interview?: Interview | null; withdrawn: boolean; can_withdraw: boolean;
  can_reapply: boolean;
  job: { job_id: number; title: string; code: string; location?: string; employment_type?: string; threshold?: number;
    company_name?: string; description?: string; requirements?: string };
  criteria?: { name: string; weight: number; score: number; evidence?: string }[];
  strengths?: { title: string; detail: string }[];
  gaps?: { skill: string; impact: "low" | "medium" | "high"; detail: string }[];
  summary?: string | null;
}

export interface CandidateProfile {
  candidate_id: number; name: string; email: string; phone?: string | null; location?: string | null;
  expected_salary?: number | null; notify_email: boolean; email_verified: boolean; completeness: number;
  cv: { filename?: string | null; uploaded_at?: string | null; version: number; parsed: boolean };
  parsed: null | { current_title?: string | null; years_experience?: number | null; education?: string | null;
    highest_education_level?: string | null; skills: { skill_name: string; proficiency_level: number }[];
    parsed_at?: string | null };
}

export interface BoardJob {
  job_id: number; code: string; title: string; department?: string; location?: string; employment_type?: string;
  description?: string; requirements?: string; min_experience?: number; education_level?: string;
  salary_min?: number | null; salary_max?: number | null; key_skills: string[]; company_name: string;
  company_location?: string | null; company_industry?: string | null; posted: string;
  applied?: boolean; application_id?: number | null;
}

export interface OutboxEmail {
  email_id: number; to_email: string; subject: string; body_text: string; has_ics: boolean;
  status: "queued" | "sent" | "failed" | "logged"; error?: string | null; created_at: string; sent_at?: string | null;
}

export interface Criterion {
  name: string; weight: number; type?: string | null; keywords: string[]; description?: string;
}

export interface Job {
  job_id: number; code: string; title: string; department?: string; location?: string; employment_type?: string;
  description?: string; requirements?: string; criteria: Criterion[]; min_experience?: number;
  education_level?: string; salary_min?: number; salary_max?: number; threshold: number;
  status: "draft" | "open" | "closed"; rubric_locked: boolean; created_by_name?: string; created_at: string;
  company_id?: number; company_name?: string;
  applicant_count?: number; evaluated_count?: number; recommended_count?: number; avg_score?: number | null;
  top_score?: number | null; updated_at?: string;
  pool?: { n: number; p25: number; median: number; p75: number } | null; in_range_count?: number; above_range_count?: number;
}

export interface Skill { skill_id?: number; skill_name: string; proficiency_level: number; years?: number | null; source?: string; }

export interface Candidate {
  candidate_id: number; name: string; email?: string; phone?: string; location?: string; current_title?: string;
  years_experience?: number; education?: string; expected_salary?: number; resume_filename?: string;
  file_type?: string; verified: boolean; consent: boolean; initials: string; created_at: string; skills: Skill[];
  parsed_data?: Record<string, any>; resume_text?: string; applications?: Application[];
  registered?: boolean; cv_version?: number;
}

export interface CriterionResult {
  name: string; score: number; weight: number; points: number; max_points: number; evidence: string;
  matched: string[]; missing: string[]; source?: string;
}

export interface Evaluation {
  criteria: CriterionResult[]; strengths: { title: string; detail: string }[];
  gaps: { skill: string; impact: "low" | "medium" | "high"; detail: string }[]; summary: string;
  interview_questions: { topic: string; question: string }[];
  recommendation?: { verdict: string; action: string; level: string }; tier?: string; engine?: string;
  usage?: { prompt_tokens?: number; output_tokens?: number };
}

export interface Benchmark {
  local: { rank: number; batch_size: number; percentile: number; batch_avg: number; batch_median: number;
    batch_top: number; batch_avg_car: number | null; batch_median_car?: number | null; car?: number | null;
    p25?: number | null; p75?: number | null; threshold?: number; scores?: number[]; gap_to_top?: number | null; gap_to_threshold?: number;
    criteria: { name: string; score: number; batch_avg: number | null; weight?: number; batch_median?: number | null; p25?: number | null; p75?: number | null }[] };
  organizational: { population: number; percentile: number; org_avg: number; historical_avg: number | null;
    historical_count: number; other_applications: { job_title: string; job_code: string; score: number; rank: number; status: string }[];
    org_median?: number | null; p25?: number | null; p75?: number | null;
    advanced?: { count: number; avg: number | null }; hired?: { count: number; avg: number | null };
    criteria?: { name: string; score: number; company_avg: number | null; company_median: number | null; count: number }[];
    skills?: { skill: string; candidate: number; company_avg: number | null; holders: number; population: number }[] };
  market: { source: string; fetched_at: string; salary_p25: number; salary_p50: number; salary_p75: number;
    median_suitability: number; salary_delta_pct: number | null; market_car: number | null; score_delta: number;
    car?: number | null; salary_used?: number | null; salary_source?: string | null;
    skills: { skill: string; candidate: number; market: number | null; delta: number | null; prevalence: number | null }[] };
}

export interface Application {
  application_id: number; candidate_id: number; job_id: number; job_title?: string; job_code?: string;
  suitability_score: number | null; cost_to_ability_ratio: number | null; salary_used: number | null;
  salary_source?: string; rank: number | null; status: string; stage_note?: string; engine?: string;
  processing_ms?: number; error?: string; notes?: string; finalized: boolean; source: string;
  tracking_code: string; uploaded_by_name?: string; submitted_at: string; evaluated_at?: string;
  has_report: boolean; report_id?: number | null; evaluation?: Evaluation; candidate?: Candidate;
  job?: Job; benchmark?: Benchmark; cv_version?: number | null; company_id?: number;
  /** Detail view only: the job's pools (score, per criterion, CAR) for reference ranges, and the stage history. */
  pool?: JobPool;
  events?: { status: string; label: string; at: string }[];
}

export interface ReportDoc {
  report_id: number; application_id: number; content_hash: string; integrity_ok: boolean; generated_at: string; generated_by_name: string;
  finalized: boolean; application: Application;
  report: {
    header: Record<string, any>; scores: Record<string, any>; recommendation?: Evaluation["recommendation"];
    synopsis: string; criteria: CriterionResult[]; strengths: Evaluation["strengths"]; gaps: Evaluation["gaps"];
    interview_questions: Evaluation["interview_questions"]; skills: Skill[]; benchmark: Benchmark;
    audit: Record<string, any>; disclaimer: string;
  };
}

/** A job's applicant pool as the charts use it (scored, not withdrawn). */
export interface JobPool {
  job_id: number; score: number[]; criteria: Record<string, number[]>; car: number[];
  points: { id: number; score: number; salary: number | null; car: number | null }[];
}

/** GET /api/compare?ids= */
export interface CompareResponse {
  items: (Application & { benchmark: Benchmark })[];
  insights: { best_score: { application_id: number; name: string; score: number };
    best_value: { application_id: number; name: string; car: number } | null; same_job: boolean };
  pool: JobPool;
}
