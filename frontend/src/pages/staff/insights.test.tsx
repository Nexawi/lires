import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockGet, renderAt } from "../../test/render";
import InsightsPage from "../InsightsPage";

const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, criteria: [], created_at: "2026-11-01T00:00:00Z" };
vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: { name: "Huda", role: "manager" }, can: () => true }) }));
vi.mock("../../lib/batch", () => ({ useBatch: () => ({ jobs: [JOB, { ...JOB, job_id: 2, title: "Engineer" }], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }) }));

const dash = (scope: string) => ({
  kpis: { resumes_total: 9, resumes_processed: 8, mean_suitability: scope === "job" ? 66.2 : 61.4, median_suitability: 65, std_suitability: 9.1,
    avg_car: 18.42, best_car: 12.1, high_match: 2, recommended: 3, threshold: 75, avg_latency_s: 4.6, failed: 1 },
  advisory: { skill: "Power BI", text: "Power BI gap detected: only 20% of applicants evidence it." },
  flow: [{ source: "Applied", target: "Scored", value: 8 }, { source: "Applied", target: "Couldn't be read", value: 1 },
    { source: "Scored", target: "At or above the pass mark", value: 3 }, { source: "Scored", target: "Below the pass mark", value: 5 },
    { source: "At or above the pass mark", target: "Interview", value: 3 }, { source: "Below the pass mark", target: "Waiting for review", value: 5 }],
  by_job: [{ job_id: 1, code: "J-1", title: "Data Analyst", applicants: 9, avg_score: 66.2, top_score: 88, recommended: 3, pool: { n: 8, p25: 58, median: 65, p75: 74 } },
    { job_id: 2, code: "J-2", title: "Engineer", applicants: 3, avg_score: 70, top_score: 80, recommended: 1, pool: null }],
  skills_heatmap: [{ skill: "SQL", weight: 30, batch_avg: 71, market_avg: 64, delta: 7, prevalence: 80, market_prevalence: 50, assessment: { label: "Surplus", level: "surplus" } }],
});

describe("insights page", () => {
  afterEach(() => vi.restoreAllMocks());

  it("switches between one job and the whole organisation", async () => {
    const get = mockGet({ "/analytics?job_id=1": dash("job"), "/analytics": dash("org") });
    renderAt("/insights", [{ path: "/insights", element: <InsightsPage /> }]);
    const results = await screen.findByRole("region", { name: "Results" });
    expect(await within(results).findByText("66.2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "All jobs" }));
    expect(await within(screen.getByRole("region", { name: "Results" })).findByText("61.4")).toBeInTheDocument();
    expect(get.mock.calls.map(([u]) => u)).toEqual(expect.arrayContaining(["/analytics?job_id=1", "/analytics"]));
  });

  it("shows the key figures, the advisory, the pipeline and the jobs side by side", async () => {
    mockGet({ "/analytics?job_id=1": dash("job"), "/analytics": dash("org") });
    renderAt("/insights", [{ path: "/insights", element: <InsightsPage /> }]);
    const results = await screen.findByRole("region", { name: "Results" });
    await within(results).findByText("Mean score");
    for (const label of ["Mean score", "Cost to ability", "High-match finalists", "Evaluation time per CV"]) expect(within(results).getByText(label)).toBeInTheDocument();
    expect(within(results).getByText("18.42")).toBeInTheDocument();
    expect(within(results).getByText("4.6 s")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Talent advisory" })).toHaveTextContent("Power BI gap detected");
    const pipeline = screen.getByRole("region", { name: "Pipeline" });
    fireEvent.click(within(pipeline).getByRole("button", { name: "Show as table" }));
    expect(within(within(pipeline).getByRole("table")).getAllByRole("row")).toHaveLength(7);
    const jobs = screen.getByRole("region", { name: "Jobs side by side" });
    expect(within(jobs).getByText("Engineer")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Skills against the market" })).toBeInTheDocument();
  });
});
