import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { queryClient } from "../../api/query";
import { mockGet, renderAt } from "../../test/render";
import AnalyticsPage from "../AnalyticsPage";
import LeaderboardPage from "../LeaderboardPage";

const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, applicant_count: 5, evaluated_count: 5,
  recommended_count: 2, criteria: [{ name: "SQL", weight: 60 }, { name: "Python", weight: 40 }], created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-20T00:00:00Z", pool: null, in_range_count: 0, above_range_count: 0 };

vi.mock("../../lib/auth", () => ({
  useAuth: () => ({ user: { name: "Huda", role: "manager", email_verified: true, company: { status: "approved" } }, can: () => true }),
}));
vi.mock("../../lib/batch", () => ({
  useBatch: () => ({ jobs: [JOB], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }),
}));

const cand = (i: number) => ({ candidate_id: 100 + i, name: `Applicant ${i}`, current_title: "Analyst", initials: "AA" });
const row = (i: number, score: number | null) => ({
  application_id: i, candidate_id: 100 + i, job_id: 1, suitability_score: score, cost_to_ability_ratio: 12.5, salary_used: 1000,
  status: "evaluated", submitted_at: "2026-11-2" + i + "T10:00:00Z", rank: i, candidate: cand(i), evaluation: { criteria: [] },
});
const list = (scores: number[], extra: { id: number; score: number }[] = []) => ({
  items: [...scores.map((s, i) => row(i + 1, s)), ...extra.map((e) => row(e.id, e.score))],
  total: scores.length + extra.length, page: 1, per_page: 25, pool: scores,
});
const DETAIL = {
  ...row(9, 87), candidate: { ...cand(9), resume_filename: "Applicant_9.pdf" }, job: JOB, events: [],
  evaluation: { summary: "Strong SQL.", criteria: [{ name: "SQL", weight: 60, score: 90 }, { name: "Python", weight: 40, score: 70 }], gaps: [], strengths: [] },
  pool: { score: [50, 60, 70, 80, 90], criteria: { SQL: [50, 60, 70, 80, 90], Python: [40, 50, 60, 70] }, car: [10, 12, 14, 16] },
};
const applicants = () => renderAt("/leaderboard", [{ path: "/leaderboard", element: <LeaderboardPage /> }]);

describe("recruiter core pages", () => {
  afterEach(() => vi.restoreAllMocks());

  it("overview shows at most 3 figures", async () => {
    mockGet({ "/analytics": { kpis: { resumes_total: 5 }, applicants_per_week: [2, 3, 2, 8, 3, 4, 2, 6].map((count, i) => ({ week: `W${i}`, start: "2026-10-05", count })),
      overview: { new_this_week: 6, interviews_next_7d: 2, above_range: 3, needs_attention: [
        { application_id: 4, candidate_id: 104, candidate_name: "Waiting Person", job_id: 1, job_title: "Data Analyst", score: 82, band: [60, 80], median: 70, submitted_at: "2026-11-01T00:00:00Z" }] } } });
    const { container } = renderAt("/analytics", [{ path: "/analytics", element: <AnalyticsPage /> }]);
    await screen.findByText("Waiting Person");
    const figures = container.querySelectorAll("[data-figure]");
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.length).toBeLessThanOrEqual(3);
  });

  it("applicants score column uses pool bands", async () => {
    mockGet({ "/applications": list([50, 60, 70, 80, 90], [{ id: 9, score: 87 }]) });
    applicants();
    await screen.findByText("Applicant 9");
    const bar = screen.getAllByRole("img").find((el) => /Applicant 9/.test(el.getAttribute("aria-label") || ""));
    expect(bar?.getAttribute("aria-label")).toContain("above range 60–80");
  });

  it("says when the pool is too small for a range", async () => {
    mockGet({ "/applications": list([50, 60, 70]) });
    applicants();
    await screen.findByText("Applicant 1");
    expect(screen.getByText(/Too few applicants for a range\./)).toBeInTheDocument();
  });

  it("compare is enabled for 2 to 4 selections", async () => {
    mockGet({ "/applications": list([50, 60, 70, 80, 90]) });
    applicants();
    await screen.findByText("Applicant 5");
    const compare = () => screen.getByRole("button", { name: /^Compare/ });
    const pick = (i: number) => fireEvent.click(screen.getByRole("checkbox", { name: `Select Applicant ${i}` }));
    pick(1);
    expect(compare()).toBeDisabled();
    pick(2);
    expect(compare()).toBeEnabled();
    pick(3); pick(4); pick(5);
    expect(compare()).toBeDisabled();
    expect(screen.getByText("Compare up to 4")).toBeInTheDocument();
  });

  it("a row opens the summary panel", async () => {
    mockGet({ "/applications/9": { application: DETAIL }, "/applications": list([50, 60, 70, 80, 90], [{ id: 9, score: 87 }]) });
    applicants();
    fireEvent.click(await screen.findByText("Applicant 9"));
    const panel = await screen.findByRole("dialog", { name: "Applicant 9" });
    expect(await within(panel).findByRole("button", { name: "View CV" })).toBeInTheDocument();
    expect(within(panel).getByText("Strong SQL.")).toBeInTheDocument();
  });

  it("a stage change refreshes the applicant list", async () => {
    mockGet({ "/applications/9": { application: DETAIL }, "/applications": list([50, 60, 70, 80, 90], [{ id: 9, score: 87 }]) });
    vi.spyOn(api, "patch").mockResolvedValue({ data: { application: { ...DETAIL, status: "shortlisted" } } });
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    applicants();
    fireEvent.click(await screen.findByText("Applicant 9"));
    const panel = await screen.findByRole("dialog", { name: "Applicant 9" });
    fireEvent.click(await within(panel).findByRole("button", { name: "Shortlist" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/applications/9", { status: "shortlisted" }));
    await waitFor(() => expect(inv).toHaveBeenCalledWith({ queryKey: ["applicants", "1"] }));
  });
});

describe("candidate page levels (Dec 2026)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the person against this job's applicants, the company and the market", async () => {
    const { default: CandidatePage } = await import("../CandidatePage");
    const bench = { local: { batch_avg: 70.1, batch_size: 6, percentile: 83 }, organizational: { org_avg: 64.3, population: 30, percentile: 92, historical_avg: null, historical_count: 0, other_applications: [] },
      market: { median_suitability: 72, salary_delta_pct: -8, source: "GCC reference" } };
    mockGet({ "/candidates/109": { candidate: { ...cand(9), skills: [], applications: [{ application_id: 9, job_title: "Data Analyst", status: "evaluated", submitted_at: "2026-11-29T10:00:00Z", suitability_score: 87 }] } },
      "/applications/9": { application: { ...DETAIL, benchmark: bench } }, "/interviews": { items: [] } });
    renderAt("/candidates/109?app=9", [{ path: "/candidates/:id", element: <CandidatePage /> }]);
    const box = await screen.findByRole("region", { name: "Compared with" });
    expect(box).toHaveTextContent(/Applicants for this job.*70\.1.*\+16\.9/);
    expect(box).toHaveTextContent(/Your company, all jobs.*92nd percentile.*64\.3.*\+22\.7/);
    expect(box).toHaveTextContent(/Market for this role.*72.*\+15/);
    expect(box).toHaveTextContent(/Salary against the market median.*−8%/);
  });
});
