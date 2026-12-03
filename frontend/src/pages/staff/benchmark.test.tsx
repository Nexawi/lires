import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockGet, renderAt } from "../../test/render";
import BenchmarkPage from "../BenchmarkPage";

const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, criteria: [], created_at: "2026-11-01T00:00:00Z" };
vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: { name: "Huda", role: "manager" }, can: () => true }) }));
vi.mock("../../lib/batch", () => ({ useBatch: () => ({ jobs: [JOB], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }) }));

const SCORES = [91, 82, 74, 66, 58];
const app = (i: number) => ({
  application_id: i + 1, candidate_id: 10 + i, job_id: 1, job_title: "Data Analyst", suitability_score: SCORES[i], salary_used: 900 + 50 * i,
  cost_to_ability_ratio: Math.round(((900 + 50 * i) / SCORES[i]) * 100) / 100, status: "evaluated",
  candidate: { name: `Person ${i + 1}`, years_experience: 3 + i, education: i % 2 ? "MSc" : "BSc", skills: [{ skill_name: "SQL", proficiency_level: 90 - 5 * i }, { skill_name: i ? "Python" : "Tableau", proficiency_level: 70 }] },
  evaluation: { criteria: [{ name: "SQL", weight: 60, score: 90 - 5 * i }, { name: "Python", weight: 40, score: 70 + 3 * i }], recommendation: { verdict: i ? "Consider" : "Strong hire" }, gaps: [] },
  benchmark: { local: { batch_avg: 74.2, batch_median: 74, batch_top: 91, batch_size: 5, percentile: 80 - 20 * i, rank: i + 1, threshold: 75, gap_to_threshold: SCORES[i] - 75, criteria: [] },
    organizational: { org_avg: 68.5, population: 20, percentile: 90 - 10 * i, historical_avg: null, historical_count: 0, other_applications: [], advanced: { count: 6, avg: 80 }, hired: { count: 1, avg: null } },
    market: { salary_p25: 800, salary_p50: 1000, salary_p75: 1300, median_suitability: 72, salary_delta_pct: -10 + 5 * i, source: "Reference", salary_used: 900 + 50 * i,
      skills: [{ skill: "SQL", candidate: 90 - 5 * i, market: 74, delta: 0, prevalence: 0.7 }] } },
});
const ITEMS = SCORES.map((_, i) => app(i));
const COMPARE = { items: ITEMS.slice(0, 4), insights: { same_job: true, best_score: { application_id: 1 }, best_value: null },
  pool: { job_id: 1, score: SCORES, car: ITEMS.map((a) => a.cost_to_ability_ratio), criteria: { SQL: [90, 85, 80, 75, 70], Python: [70, 73, 76, 79, 82] },
    points: ITEMS.map((a) => ({ id: a.application_id, score: a.suitability_score, salary: a.salary_used, car: a.cost_to_ability_ratio })) } };
const ANALYTICS = { kpis: { resumes_total: 5 }, funnel: [{ stage: "Received", hint: "", count: 5, pct: 100 }, { stage: "Interview", hint: "", count: 2, pct: 40 }],
  skills_heatmap: [{ skill: "SQL", weight: 30, batch_avg: 71, market_avg: 64, delta: 7, prevalence: 80, market_prevalence: 50, assessment: { label: "Surplus", level: "surplus" } }] };

describe("benchmarks page", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the first 4 of 5 requested candidates and says so", async () => {
    const get = mockGet({ "/compare": COMPARE, "/applications": { items: ITEMS, total: 5, pool: SCORES }, "/analytics": ANALYTICS, "/benchmarks": { items: [] } });
    renderAt("/benchmark?ids=1,2,3,4,5", [{ path: "/benchmark", element: <BenchmarkPage /> }]);
    expect(await screen.findByText("Showing the first 4 candidates")).toBeInTheDocument();
    expect(get.mock.calls.some(([u]) => u === "/compare?ids=1,2,3,4")).toBe(true);
  });

  it("each chart can be read as a table with the same values", async () => {
    mockGet({ "/compare": COMPARE, "/applications": { items: ITEMS, total: 5, pool: SCORES }, "/analytics": ANALYTICS, "/benchmarks": { items: [] } });
    renderAt("/benchmark?ids=1,2,3", [{ path: "/benchmark", element: <BenchmarkPage /> }]);
    const pool = await screen.findByRole("region", { name: "Where they sit in the pool" });
    await screen.findByRole("region", { name: "Criteria side by side" });
    await within(pool).findByRole("img");
    for (const b of screen.getAllByRole("button", { name: "Show as table" })) fireEvent.click(b);
    const crit = within(screen.getByRole("region", { name: "Criteria side by side" })).getByRole("table");
    expect(within(crit).getByRole("columnheader", { name: "Person 2" })).toBeInTheDocument();
    expect(within(crit).getAllByRole("row")[1]).toHaveTextContent(/SQL.*60%.*90.*85.*80/);
    const strip = within(pool).getByRole("table");
    expect(within(strip).getAllByRole("row")).toHaveLength(SCORES.length + 1);
    const value = within(screen.getByRole("region", { name: "Value for money" })).getByRole("table");
    expect(value).toHaveTextContent("Person 1");
    expect(value).toHaveTextContent("9.89");
    expect(screen.getAllByRole("table").length).toBeGreaterThanOrEqual(4);
  });
});

describe("benchmarks compare people only (Dec 2026)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows each candidate against the job's applicants, the company and the market, and no job-level charts", async () => {
    const get = mockGet({ "/compare": COMPARE, "/applications": { items: ITEMS, total: 5, pool: SCORES }, "/benchmarks": { items: [] } });
    renderAt("/benchmark?ids=1,2", [{ path: "/benchmark", element: <BenchmarkPage /> }]);
    const levels = await screen.findByRole("region", { name: "Against the company and the market" });
    await within(levels).findAllByRole("img");
    fireEvent.click(within(levels).getByRole("button", { name: "Show as table" }));
    const row = within(within(levels).getByRole("table")).getAllByRole("row")[1];
    expect(row).toHaveTextContent(/Person 1.*91.*\+16\.8.*\+22\.5.*\+19.*90th.*−10%/);
    expect(screen.queryByRole("region", { name: "Pipeline" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Skills against the market" })).toBeNull();
    expect(get.mock.calls.some(([u]) => String(u).startsWith("/analytics"))).toBe(false);
  });
});

describe("benchmarks in more detail (Dec 2026)", () => {
  afterEach(() => vi.restoreAllMocks());
  const open = (cmp: unknown = COMPARE, ids = "1,2") => {
    mockGet({ "/compare": cmp, "/applications": { items: ITEMS, total: 5, pool: SCORES }, "/benchmarks": { items: [] } });
    renderAt(`/benchmark?ids=${ids}`, [{ path: "/benchmark", element: <BenchmarkPage /> }]);
  };

  it("head to head marks the best candidate in each row", async () => {
    open();
    const t = await screen.findByRole("table", { name: "Head to head" });
    expect(within(t).getByRole("row", { name: /^Score/ })).toHaveTextContent(/91\s*\(best\)/);
    expect(within(t).getByRole("row", { name: /^Expected salary/ })).toHaveTextContent(/900 BHD\s*\(best\)/);
    expect(within(t).getByRole("row", { name: /^Education/ })).not.toHaveTextContent("(best)");
  });

  it("levels in detail draws the differences and lists each level across the compared candidates", async () => {
    open();
    const region = await screen.findByRole("region", { name: "Levels in detail" });
    expect(await within(region).findByRole("img", { name: /difference from each level/i })).toBeInTheDocument();
    for (const h of ["This job", "Your company", "The market"]) expect(within(region).getByRole("table", { name: h })).toBeInTheDocument();
    expect(within(region).getByRole("table", { name: "Your company" })).toHaveTextContent("Too few to compare (1)");
  });

  it("skills side by side is a heatmap with the market as the last column", async () => {
    open();
    const t = await screen.findByRole("table", { name: "Skills side by side" });
    const heads = within(t).getAllByRole("columnheader");
    expect(heads[heads.length - 1]).toHaveTextContent("Market");
    expect(within(t).getAllByRole("row")[1]).toHaveTextContent(/SQL.*90.*85.*74/);
  });

  it("candidates from different jobs still get a head to head", async () => {
    open({ ...COMPARE, insights: { ...COMPARE.insights, same_job: false } });
    const t = await screen.findByRole("table", { name: "Head to head" });
    expect(within(t).getByRole("row", { name: /^Rank in their job/ })).toHaveTextContent("1st of 5");
  });
});
