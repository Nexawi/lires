import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockGet, navigateTo, renderAt } from "../../test/render";
import ApplicationDetailPage from "./ApplicationDetailPage";
import ApplicationsPage from "./ApplicationsPage";
import DashboardPage from "./DashboardPage";
import ProfilePage from "./ProfilePage";

vi.mock("../../lib/auth", () => ({
  useAuth: () => ({ user: { name: "Fatima Ali", role: "candidate", email_verified: true }, refresh: vi.fn() }),
}));

const app = (id: number, status: string, score: number | null) => ({
  application_id: id, status, stage_label: status === "evaluated" ? "Under review" : status, submitted_at: "2026-11-20T10:00:00Z",
  score, tier: score ? "B" : null, timeline: [{ status: "received", label: "Received", at: "2026-11-20T10:00:00Z" }],
  interviews: [], active_interview: null, withdrawn: false, can_withdraw: true, can_reapply: false,
  job: { job_id: id, title: `Data Analyst ${id}`, code: "J-1", company_name: "Bahrain FinServe" },
  criteria: [{ name: "SQL", weight: 40, score: 81, evidence: "Five years of SQL" }],
  strengths: [{ title: "SQL", detail: "Strong" }], gaps: [{ skill: "Power BI", impact: "medium", detail: "Not shown" }],
  summary: "Good match.",
});
const PROFILE = { candidate_id: 1, name: "Fatima Ali", email: "f@x.bh", notify_email: true, email_verified: true, completeness: 71,
  cv: { filename: "Fatima_Ali_CV.pdf", uploaded_at: "2026-11-01T00:00:00Z", version: 1, parsed: true },
  parsed: { current_title: "Analyst", years_experience: 4, skills: [{ skill_name: "SQL", proficiency_level: 80 }] } };
const ANALYTICS = { completeness: 71, by_stage: { "Under review": 2 }, avg_score: 70, scores: [], top_gaps: [{ skill: "Power BI", count: 2 }],
  skills_vs_market: [{ skill: "SQL", you: 80, market: 62, prevalence: 40 }], upcoming_interviews: [] };

describe("candidate pages", () => {
  afterEach(() => vi.restoreAllMocks());

  it("never show pool data (rank, percentile, ranges, Cost-to-Ability)", async () => {
    mockGet({ "/me/applications/7": { application: app(7, "evaluated", 64) }, "/me/applications": { items: [app(7, "evaluated", 64)] } });
    const list = renderAt("/me/applications", [{ path: "/me/applications", element: <ApplicationsPage /> }]);
    await screen.findByText("Data Analyst 7");
    const detail = renderAt("/me/applications/7", [{ path: "/me/applications/:id", element: <ApplicationDetailPage /> }]);
    await screen.findByText("Good match.");
    for (const c of [list.container, detail.container]) {
      expect(c.textContent).not.toMatch(/percentile|\brank|Cost-to-Ability|above range|below range/i);
      c.querySelectorAll("[data-mode]").forEach((el) => expect(el).toHaveAttribute("data-mode", "threshold"));
    }
    expect(detail.container.querySelectorAll("[data-mode]").length).toBeGreaterThan(1);
  });

  it("shows a skeleton first, then the content", async () => {
    let release: (v: unknown) => void = () => {};
    const { api } = await import("../../api/client");
    vi.spyOn(api, "get").mockImplementation(() => new Promise((r) => { release = r; }));
    renderAt("/me/applications", [{ path: "/me/applications", element: <ApplicationsPage /> }]);
    expect(screen.getAllByText("Loading").length).toBeGreaterThan(0);
    await act(async () => release({ data: { items: [app(3, "evaluated", 70)] } }));
    await screen.findByText("Data Analyst 3");
    expect(screen.queryByText("Loading")).toBeNull();
  });

  it("View CV opens the in-app viewer", async () => {
    mockGet({ "/me/profile": { profile: PROFILE }, "/me/analytics": ANALYTICS, "/me/cv": new Blob(["x"], { type: "application/msword" }) });
    renderAt("/me/profile", [{ path: "/me/profile", element: <ProfilePage /> }]);
    fireEvent.click(await screen.findByRole("button", { name: "View CV" }));
    expect(await screen.findByRole("dialog", { name: "Fatima_Ali_CV.pdf" })).toBeInTheDocument();
  });

  it("a revisit within a minute comes from the cache", async () => {
    const get = mockGet({ "/me/applications": { items: [app(5, "evaluated", 70)] }, "/me/analytics": ANALYTICS, "/me/profile": { profile: PROFILE } });
    renderAt("/me/applications", [{ path: "/me/applications", element: <ApplicationsPage /> }, { path: "/me", element: <DashboardPage /> }]);
    await screen.findByText("Data Analyst 5");
    act(() => navigateTo("/me"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /Welcome/ })).toBeInTheDocument());
    act(() => navigateTo("/me/applications"));
    await screen.findByText("Data Analyst 5");
    expect(get.mock.calls.filter(([u]) => u === "/me/applications")).toHaveLength(1);
  });
});

describe("candidate pass mark (final review)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("bars and the note use the job's own pass mark", async () => {
    const a = app(9, "evaluated", 73);
    const withMark = { ...a, job: { ...a.job, threshold: 70 } };
    mockGet({ "/me/applications/9": { application: withMark } });
    renderAt("/me/applications/9", [{ path: "/me/applications/:id", element: <ApplicationDetailPage /> }]);
    await screen.findByText("Good match.");
    expect(screen.getAllByRole("img").some((el) => /Your score 73, pass mark 70/.test(el.getAttribute("aria-label") || ""))).toBe(true);
    expect(screen.getByText(/pass mark \(70 and above\)/)).toBeInTheDocument();
  });
});
