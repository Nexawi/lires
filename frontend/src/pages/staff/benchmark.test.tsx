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
  cost_to_ability_ratio: Math.round(((900 + 50 * i) / SCORES[i]) * 100) / 100, status: "evaluated", candidate: { name: `Person ${i + 1}` },
  evaluation: { criteria: [{ name: "SQL", weight: 60, score: 90 - 5 * i }, { name: "Python", weight: 40, score: 70 + 3 * i }] },
  benchmark: { market: { salary_p25: 800, salary_p50: 1000, salary_p75: 1300, source: "Reference" } },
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
