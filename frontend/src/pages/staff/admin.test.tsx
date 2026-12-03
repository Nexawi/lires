import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { Only, STAFF } from "../../shell/guards";
import { mockGet, renderAt } from "../../test/render";
import CompaniesPage from "../admin/CompaniesPage";
import OutboxPage from "../admin/OutboxPage";
import RubricsPage from "../RubricsPage";

vi.mock("../../lib/auth", () => ({
  useAuth: () => ({ user: { name: "Admin", role: "admin" }, can: (...r: string[]) => r.includes("admin") || r.includes("manager"), home: "/admin/companies" }),
}));
const JOB = { job_id: 1, code: "J-1", title: "Data Analyst", status: "open", threshold: 75, rubric_locked: false, applicant_count: 3, created_at: "2026-11-01T00:00:00Z",
  criteria: [{ name: "SQL", weight: 40, keywords: ["SQL"], type: "skills" }, { name: "Python", weight: 40, keywords: [], type: "skills" }, { name: "Communication", weight: 10, keywords: [], type: "soft" }] };
vi.mock("../../lib/batch", () => ({ useBatch: () => ({ jobs: [JOB], job: JOB, loaded: true, setJobId: vi.fn(), reload: vi.fn() }) }));

describe("manager and admin pages", () => {
  afterEach(() => vi.restoreAllMocks());

  it("a rubric can only be saved when the weights total 100", async () => {
    renderAt("/rubrics/1", [{ path: "/rubrics/:jobId", element: <RubricsPage /> }]);
    expect(await screen.findByText("Total 90 / 100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save and re-score" })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Communication weight" }), { target: { value: "20" } });
    expect(screen.getByText("Total 100 / 100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("approving a company asks for confirmation first", async () => {
    mockGet({ "/admin/companies": { items: [{ company_id: 3, name: "Pending Startup", status: "pending", industry: "Tech", staff_count: 1, job_count: 0, open_jobs: 0,
      created_at: "2026-11-01T00:00:00Z", managers: [{ name: "Owner", email: "owner@x.bh", email_verified: true }] }] } });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    renderAt("/admin/companies", [{ path: "/admin/companies", element: <CompaniesPage /> }]);
    fireEvent.click(await screen.findByRole("button", { name: "Approve Pending Startup" }));
    expect(post).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Approve Pending Startup?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith("/admin/companies/3/approve", undefined);
  });

  it("an outbox row opens the message", async () => {
    mockGet({ "/admin/outbox": { items: [{ email_id: 1, to_email: "a@x.bh", subject: "Interview invitation", body_text: "Dear Ali, please confirm.",
      status: "logged", has_ics: true, created_at: "2026-11-30T10:00:00Z" }] } });
    renderAt("/admin/outbox", [{ path: "/admin/outbox", element: <OutboxPage /> }]);
    fireEvent.click(await screen.findByText("Interview invitation"));
    const panel = await screen.findByRole("dialog", { name: "Interview invitation" });
    expect(within(panel).getByText("Dear Ali, please confirm.")).toBeInTheDocument();
  });

  it("an admin opening a company-only page is sent home", async () => {
    renderAt("/jobs", [
      { path: "/jobs", element: <Only roles={STAFF}><p>Jobs page</p></Only> },
      { path: "/admin/companies", element: <p>Companies home</p> },
    ]);
    expect(await screen.findByText("Companies home")).toBeInTheDocument();
    expect(screen.queryByText("Jobs page")).toBeNull();
  });
});
