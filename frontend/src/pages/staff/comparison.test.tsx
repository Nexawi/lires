import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { B3 as B } from "../../test/fixtures";
import { api } from "../../api/client";
import { mockGet, renderAt } from "../../test/render";
import CandidatePage from "../CandidatePage";
import ReportDetailPage from "../ReportDetailPage";

vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: { name: "Huda", role: "manager" }, can: () => true }) }));
const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, criteria: [], created_at: "2026-11-01T00:00:00Z" };
vi.mock("../../lib/batch", () => ({ useBatch: () => ({ jobs: [JOB], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }) }));

const POOL = { job_id: 1, score: [55, 62, 68, 71, 74, 79, 83, 91], criteria: { SQL: [70, 75, 80, 85], Python: [60, 65, 70, 75] }, car: [12, 14, 16, 18], points: [] };
const APP = (bench: unknown) => ({ application_id: 9, candidate_id: 109, job_id: 1, status: "evaluated", suitability_score: 80, cost_to_ability_ratio: 17.5, salary_used: 1400,
  job: JOB, events: [], notes: "", candidate: { candidate_id: 109, name: "Applicant 9", initials: "A9", skills: [] }, pool: POOL, benchmark: bench,
  evaluation: { summary: "Strong SQL.", criteria: [{ name: "SQL", weight: 70, score: 90 }, { name: "Python", weight: 30, score: 70 }], gaps: [], strengths: [] } });
const page = (tab: string, bench: unknown = B) => {
  mockGet({ "/candidates/109": { candidate: { candidate_id: 109, name: "Applicant 9", initials: "A9", skills: [], applications: [{ application_id: 9, job_title: "Data Analyst", status: "evaluated", submitted_at: "2026-11-29T10:00:00Z", suitability_score: 80 }] } },
    "/applications/9": { application: APP(bench) }, "/interviews": { items: [] } });
  renderAt(`/candidates/109?app=9${tab}`, [{ path: "/candidates/:id", element: <CandidatePage /> }]);
};

describe("comparison in detail", () => {
  afterEach(() => vi.restoreAllMocks());

  it("each level uses its own chart type", async () => {
    page("&tab=comparison");
    for (const n of [/scores among this job's applicants/i, /criteria against the job/i, /spread across the company/i, /criteria against the company/i,
      /skills against the company/i, /salary against the market/i, /skills against the market/i]) expect(await screen.findByRole("img", { name: n })).toBeInTheDocument();
  });

  it("the Comparison tab shows all three levels in detail", async () => {
    page("&tab=comparison");
    for (const h of ["This job", "Your company", "The market"]) expect(await screen.findByRole("heading", { name: h })).toBeInTheDocument();
    expect(screen.getAllByText("Too few to compare (2)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Above the market range").length).toBeGreaterThan(0);
    expect(screen.getByText(/Market figures: Reference/)).toBeInTheDocument();
  });

  it("Full comparison on the Evaluation tab opens the Comparison tab", async () => {
    page("");
    fireEvent.click(await screen.findByRole("button", { name: "Full comparison" }));
    expect(await screen.findByRole("heading", { name: "This job" })).toBeInTheDocument();
  });

  it("an unscored application says so on the Comparison tab", async () => {
    page("&tab=comparison", null);
    expect(await screen.findByText("Not scored yet")).toBeInTheDocument();
  });

  it("the report carries the comparison in detail", async () => {
    const app = APP(B);
    const report = { report_id: 5, application_id: 9, integrity_ok: true, finalized: false, generated_at: "2026-11-30T10:00:00Z", generated_by_name: "System", application: app,
      report: { header: { candidate_name: "Applicant 9", job_title: "Data Analyst", job_code: "J-1" },
        scores: { suitability: 80, cost_to_ability_ratio: 17.5, salary_used: 1400, salary_source: "cv", tier: "B", rank: 3, batch_size: 12, percentile: 75, formula: "Salary ÷ Score" },
        synopsis: "Solid analyst.", criteria: [], strengths: [], gaps: [], interview_questions: [], skills: [], audit: {}, disclaimer: "Advisory only.",
        benchmark: { local: { batch_size: 4 }, organizational: {}, market: {} } } };
    mockGet({ "/reports/5": { report }, "/applications/9": { application: app }, "/interviews": { items: [] } });
    renderAt("/reports/5", [{ path: "/reports/:id", element: <ReportDetailPage /> }]);
    expect(await screen.findByRole("heading", { name: "Comparison in detail" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "This job" })).toBeInTheDocument();
  });
});

describe("report comparison source (review fix)", () => {
  afterEach(() => vi.restoreAllMocks());
  const report = (bench: unknown) => ({ report_id: 5, application_id: 9, integrity_ok: true, finalized: true, generated_at: "2026-11-30T10:00:00Z", generated_by_name: "System", application: APP(null),
    report: { header: { candidate_name: "Applicant 9", job_title: "Data Analyst", job_code: "J-1" },
      scores: { suitability: 80, cost_to_ability_ratio: 17.5, salary_used: 1400, salary_source: "cv", tier: "B", rank: 3, batch_size: 12, percentile: 75, formula: "Salary ÷ Score" },
      synopsis: "", criteria: [], strengths: [], gaps: [], interview_questions: [], skills: [], audit: {}, disclaimer: "Advisory only.", benchmark: bench } });

  it("a report made with the detailed comparison shows the figures stored with it, not today's", async () => {
    const live = { ...B, organizational: { ...B.organizational, org_avg: 50 } };
    mockGet({ "/reports/5": { report: report(B) }, "/applications/9": { application: APP(live) }, "/interviews": { items: [] } });
    renderAt("/reports/5", [{ path: "/reports/:id", element: <ReportDetailPage /> }]);
    const company = await screen.findByRole("region", { name: "Your company" });
    expect(company).toHaveTextContent("68.5");
    expect(company).not.toHaveTextContent(/\b50\b/);
    expect(screen.getByText("Figures as stored with this report")).toBeInTheDocument();
  });

  it("an older report waits for current figures instead of showing empty ones", async () => {
    mockGet({ "/reports/5": { report: report({ local: { batch_size: 4 }, organizational: {}, market: {} }) }, "/interviews": { items: [] } });
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith("/reports/5")) return { data: { report: report({ local: { batch_size: 4 }, organizational: {}, market: {} }) } };
      if (url.startsWith("/applications/9")) return new Promise(() => {});  // still loading
      return { data: { items: [] } };
    });
    renderAt("/reports/5", [{ path: "/reports/:id", element: <ReportDetailPage /> }]);
    expect(await screen.findByRole("heading", { name: "Comparison in detail" })).toBeInTheDocument();
    expect(screen.queryByText(/Too few to compare/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Your company" })).toBeNull();
  });
});
