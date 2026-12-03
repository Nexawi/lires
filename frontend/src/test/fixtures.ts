import type { Benchmark } from "../api/types";

/** A full comparison block (every level) shared by the transform, chart and page tests. */
export const B: Benchmark = {
  local: { rank: 3, batch_size: 12, percentile: 75, batch_avg: 72.4, batch_median: 74, batch_top: 91, batch_avg_car: 14.2, batch_median_car: 13.9,
    car: 17.5, p25: 70, p75: 82, threshold: 75, gap_to_top: 11, gap_to_threshold: 5,
    criteria: [{ name: "Python", score: 70, weight: 30, batch_avg: 66, batch_median: 65, p25: 60, p75: 72 },
      { name: "SQL", score: 90, weight: 70, batch_avg: 78.5, batch_median: 80, p25: 74, p75: 85 }] },
  organizational: { population: 40, percentile: 82, org_avg: 68.5, org_median: 69, p25: 61, p75: 77, historical_avg: 66, historical_count: 28, other_applications: [],
    advanced: { count: 6, avg: 81.2 }, hired: { count: 2, avg: null },
    criteria: [{ name: "Python", score: 70, company_avg: 64, company_median: 63, count: 18 }, { name: "SQL", score: 90, company_avg: null, company_median: null, count: 3 }],
    skills: [{ skill: "SQL", candidate: 88, company_avg: 71, holders: 15, population: 40 }, { skill: "Go", candidate: 60, company_avg: null, holders: 1, population: 40 }] },
  market: { source: "Reference", fetched_at: "2026-12-01T00:00:00Z", salary_p25: 800, salary_p50: 1000, salary_p75: 1300, median_suitability: 72,
    salary_delta_pct: 40, market_car: 13.89, score_delta: 8, car: 17.5, salary_used: 1400,
    skills: [{ skill: "SQL", candidate: 88, market: 74, delta: 14, prevalence: 0.72 }, { skill: "Go", candidate: 60, market: 60, delta: 0, prevalence: 0.12 }] },
};

/** The same block with three criteria that all have a company figure, so the radar is drawn. */
export const B3: Benchmark = {
  ...B,
  local: { ...B.local, criteria: [...B.local.criteria, { name: "Communication", score: 76, weight: 20, batch_avg: 70, batch_median: 71, p25: 64, p75: 78 }] },
  organizational: { ...B.organizational, criteria: [{ name: "Python", score: 70, company_avg: 64, company_median: 63, count: 18 },
    { name: "SQL", score: 90, company_avg: 75, company_median: 76, count: 12 }, { name: "Communication", score: 76, company_avg: 70, company_median: 70, count: 9 }] },
};
