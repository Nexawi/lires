import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, download } from "../../api/client";
import { mockGet, renderAt } from "../../test/render";
import InterviewsPage from "../InterviewsPage";
import NotificationsPage from "../NotificationsPage";
import ReportDetailPage from "../ReportDetailPage";
import UploadPage from "../UploadPage";

vi.mock("../../api/client", async (orig) => ({ ...(await orig<typeof import("../../api/client")>()), download: vi.fn() }));
vi.mock("../../lib/auth", () => ({ useAuth: () => ({ user: { name: "Huda", role: "manager" }, can: () => true }) }));
const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, criteria: [{ name: "SQL", weight: 100 }], created_at: "2026-11-01T00:00:00Z" };
vi.mock("../../lib/batch", () => ({ useBatch: () => ({ jobs: [JOB], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }) }));

const IV = (id: number, status = "scheduled") => ({ interview_id: id, application_id: 10 + id, scheduled_at: "2026-12-08T07:00:00Z", duration_min: 45, mode: "onsite",
  status, candidate_name: `Person ${id}`, job_title: "Data Analyst", job_code: "J-1", candidate_registered: true, candidate_id: 20 + id });

describe("recruiter secondary pages", () => {
  afterEach(() => vi.restoreAllMocks());

  it("interviews keep each filter's list in the cache", async () => {
    const get = mockGet({ "/interviews?when=upcoming": { items: [IV(1)] }, "/interviews?when=past": { items: [IV(2, "completed")] } });
    renderAt("/interviews", [{ path: "/interviews", element: <InterviewsPage /> }]);
    await screen.findByText("Person 1");
    fireEvent.click(screen.getByRole("radio", { name: "Past" }));
    await screen.findByText("Person 2");
    fireEvent.click(screen.getByRole("radio", { name: "Upcoming" }));
    await screen.findByText("Person 1");
    expect(get.mock.calls.filter(([u]) => String(u).startsWith("/interviews")).length).toBe(2);
  });

  it("report exports keep their paths", async () => {
    const app = { application_id: 7, candidate_id: 3, status: "evaluated", notes: "", candidate: { name: "Person 7", initials: "P7" },
      pool: { job_id: 1, score: [50, 60, 70, 80], criteria: { SQL: [50, 60, 70, 80] }, car: [10, 12, 14, 16], points: [] } };
    const report = { report_id: 5, application_id: 7, integrity_ok: true, finalized: false, generated_at: "2026-11-30T10:00:00Z", generated_by_name: "System", application: app,
      report: { header: { candidate_name: "Person 7", job_title: "Data Analyst", job_code: "J-1" },
        scores: { suitability: 72, cost_to_ability_ratio: 13.9, salary_used: 1000, salary_source: "cv", tier: "B", rank: 2, batch_size: 4, percentile: 60, formula: "Salary ÷ Score" },
        recommendation: { verdict: "Consider", action: "Interview", level: "consider" }, synopsis: "Solid analyst.",
        criteria: [{ name: "SQL", weight: 100, score: 72, points: 72, max_points: 100, evidence: "Five years", matched: [], missing: [] }],
        strengths: [], gaps: [], interview_questions: [], skills: [], audit: { document: "cv.pdf" }, disclaimer: "Advisory only.",
        benchmark: { local: { batch_size: 4, batch_avg: 65, batch_avg_car: 13 }, organizational: {}, market: { salary_p25: 800, salary_p50: 1000, salary_p75: 1300, market_car: 14, source: "Ref", fetched_at: "2026-11-01T00:00:00Z" } } } };
    mockGet({ "/reports/5": { report }, "/applications/7": { application: app } });
    renderAt("/reports/5", [{ path: "/reports/:id", element: <ReportDetailPage /> }]);
    fireEvent.click(await screen.findByRole("button", { name: /PDF/ }));
    fireEvent.click(screen.getByRole("button", { name: /CSV/ }));
    expect(download).toHaveBeenCalledWith("/reports/5/pdf", expect.any(String));
    expect(download).toHaveBeenCalledWith("/reports/5/csv", expect.any(String));
    expect(await screen.findByText("Solid analyst.")).toBeInTheDocument();
  });

  it("a report on a small pool says so and words the standing correctly", async () => {
    const app = { application_id: 8, candidate_id: 3, status: "evaluated", notes: "", suitability_score: 72, candidate: { name: "P8", initials: "P8" },
      pool: { job_id: 1, score: [60, 72, 80], criteria: {}, car: [], points: [] } };
    const report = { report_id: 6, application_id: 8, integrity_ok: true, finalized: false, generated_at: "2026-11-30T10:00:00Z", generated_by_name: "System", application: app,
      report: { header: { candidate_name: "P8", job_title: "Data Analyst" }, scores: { suitability: 72, cost_to_ability_ratio: 13, salary_used: 900, tier: "B", rank: 1, batch_size: 3, percentile: 1 },
        synopsis: "Fine.", criteria: [], strengths: [], gaps: [], interview_questions: [], skills: [], audit: {}, disclaimer: "",
        benchmark: { local: { batch_avg_car: 13 }, organizational: {}, market: { median_suitability: 70 } } } };
    mockGet({ "/reports/6": { report }, "/applications/8": { application: app } });
    renderAt("/reports/6", [{ path: "/reports/:id", element: <ReportDetailPage /> }]);
    await screen.findByText("Fine.");
    expect((await screen.findAllByText(/Too few applicants for a range/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Shaded: middle half/)).toBeNull();
    expect(screen.getByText(/1st of 3 for this job/)).toBeInTheDocument();
  });

  it("upload lists each file with its own progress", async () => {
    mockGet({ "/applications/recent": { items: [] } });
    renderAt("/upload", [{ path: "/upload", element: <UploadPage /> }]);
    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    const files = [new File(["a"], "Ali_CV.pdf", { type: "application/pdf" }), new File(["b"], "Sara_CV.docx")];
    await act(async () => { fireEvent.change(input, { target: { files } }); });
    const list = screen.getByRole("list", { name: "Files" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    rows.forEach((r) => expect(within(r).getByRole("progressbar")).toBeInTheDocument());
  });

  it("notifications show a skeleton, then a list grouped by day", async () => {
    let release: (v: unknown) => void = () => {};
    const { api } = await import("../../api/client");
    vi.spyOn(api, "get").mockImplementation(() => new Promise((r) => { release = r; }));
    const today = new Date().toISOString();
    renderAt("/notifications", [{ path: "/notifications", element: <NotificationsPage /> }]);
    expect(screen.getAllByText("Loading").length).toBeGreaterThan(0);
    await act(async () => release({ data: { items: [
      { notification_id: 1, type: "x", title: "New applicant", read: false, created_at: today },
      { notification_id: 2, type: "x", title: "Interview confirmed", read: true, created_at: "2026-11-02T09:00:00Z" }] } }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: /2 Nov/ })).toBeInTheDocument();
    expect(screen.getByText("New applicant").closest("li")?.querySelector("[data-unread]")).not.toBeNull();
    expect(screen.getByText("Interview confirmed").closest("li")?.querySelector("[data-unread]")).toBeNull();
  });
});

describe("mark as read (Dec 2026)", () => {
  afterEach(() => vi.restoreAllMocks());
  const items = () => [{ notification_id: 1, type: "x", title: "New applicant", read: false, created_at: new Date().toISOString() },
    { notification_id: 2, type: "x", title: "Interview confirmed", read: false, created_at: new Date().toISOString() }];

  it("marks everything read at once and keeps it read", async () => {
    mockGet({ "/notifications": () => ({ items: items(), unread: 2 }) });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { unread: 0 } });
    renderAt("/notifications", [{ path: "/notifications", element: <NotificationsPage /> }]);
    await screen.findByText("New applicant");
    expect(document.querySelectorAll("[data-unread]")).toHaveLength(2);
    vi.mocked(api.get).mockImplementation(async () => ({ data: { items: items().map((n) => ({ ...n, read: true })), unread: 0 } }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(document.querySelectorAll("[data-unread]")).toHaveLength(0));
    expect(post).toHaveBeenCalledWith("/notifications/read", { all: true });
  });

  it("says so when the server refuses, and leaves them unread", async () => {
    mockGet({ "/notifications": () => ({ items: items(), unread: 2 }) });
    vi.spyOn(api, "post").mockRejectedValue(Object.assign(new Error("x"), { response: { status: 500, data: { error: "Database unavailable" } } }));
    renderAt("/notifications", [{ path: "/notifications", element: <NotificationsPage /> }]);
    await screen.findByText("New applicant");
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(await screen.findByText(/Couldn't mark as read/)).toBeInTheDocument();
    await waitFor(() => expect(document.querySelectorAll("[data-unread]")).toHaveLength(2));
  });
});
