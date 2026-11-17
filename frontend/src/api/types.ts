export type Role = "admin" | "manager" | "recruiter";

export interface User {
  user_id: number; name: string; email: string; role: Role; title?: string; department?: string;
  is_active: boolean; last_login?: string; created_at: string;
}

export interface Criterion {
  name: string; weight: number; type?: string | null; keywords: string[]; description?: string;
}

export interface Job {
  job_id: number; code: string; title: string; department?: string; location?: string; employment_type?: string;
  description?: string; requirements?: string; criteria: Criterion[]; min_experience?: number;
  education_level?: string; salary_min?: number; salary_max?: number; threshold: number;
  status: "draft" | "open" | "closed"; rubric_locked: boolean; created_by_name?: string; created_at: string;
  applicant_count?: number; evaluated_count?: number; recommended_count?: number; avg_score?: number | null;
  top_score?: number | null;
}

export interface Skill { skill_id?: number; skill_name: string; proficiency_level: number; years?: number | null; source?: string; }

export interface Candidate {
  candidate_id: number; name: string; email?: string; phone?: string; location?: string; current_title?: string;
  years_experience?: number; education?: string; expected_salary?: number; resume_filename?: string;
  file_type?: string; verified: boolean; consent: boolean; initials: string; created_at: string; skills: Skill[];
  parsed_data?: Record<string, any>; resume_text?: string; applications?: Application[];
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
    batch_top: number; batch_avg_car: number | null; criteria: { name: string; score: number; batch_avg: number }[] };
  organizational: { population: number; percentile: number; org_avg: number; historical_avg: number | null;
    historical_count: number; other_applications: { job_title: string; job_code: string; score: number; rank: number; status: string }[] };
  market: { source: string; fetched_at: string; salary_p25: number; salary_p50: number; salary_p75: number;
    median_suitability: number; salary_delta_pct: number | null; market_car: number | null; score_delta: number;
    skills: { skill: string; candidate: number; market: number | null; delta: number | null; prevalence: number | null }[] };
}

export interface Application {
  application_id: number; candidate_id: number; job_id: number; job_title?: string; job_code?: string;
  suitability_score: number | null; cost_to_ability_ratio: number | null; salary_used: number | null;
  salary_source?: string; rank: number | null; status: string; stage_note?: string; engine?: string;
  processing_ms?: number; error?: string; notes?: string; finalized: boolean; source: string;
  tracking_code: string; uploaded_by_name?: string; submitted_at: string; evaluated_at?: string;
  has_report: boolean; report_id?: number | null; evaluation?: Evaluation; candidate?: Candidate;
  job?: Job; benchmark?: Benchmark;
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
