import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { queryClient } from "../api/query";
import type { Role, User } from "../api/types";

const prefetchJobs = vi.fn();
vi.mock("../routes", () => ({ routePrefetch: new Proxy({}, { get: (_, k) => (k === "/jobs" ? prefetchJobs : () => {}) }) }));
let currentUser: User;
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ user: currentUser, logout: vi.fn(), can: (...r: Role[]) => r.includes(currentUser.role), home: "/" }),
  ROLE_LABEL: { admin: "Platform admin", manager: "HR manager", recruiter: "Recruiter", candidate: "Candidate" },
}));

import { navFor } from "./nav";
import { AppShell } from "./AppShell";

const user = (role: Role, company = "Gulf Tech Solutions"): User => ({
  user_id: 1, name: "Hussain Al-Aali", email: "h@x.bh", role, is_active: true, created_at: "", email_verified: true,
  notify_email: true, company: role === "admin" || role === "candidate" ? null : { company_id: 1, name: company, status: "approved" },
});
const flat = (role: Role) => navFor(role).flatMap((g) => g.items.map((i) => `${i.label} ${i.to}`));
const shell = (role: Role, company?: string) => {
  currentUser = user(role, company);
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={["/analytics"]}>
    <AppShell><p>page</p></AppShell></MemoryRouter></QueryClientProvider>);
};

describe("navigation per role", () => {
  it("candidate", () => {
    expect(flat("candidate")).toEqual(["Overview /me", "Find jobs /me/jobs", "Applications /me/applications", "Profile & CV /me/profile"]);
  });
  it("recruiter", () => {
    expect(navFor("recruiter").map((g) => g.title)).toEqual(["Work", "Analysis", "Tools", "Company"]);
    expect(flat("recruiter")).toEqual(["Overview /analytics", "Jobs /jobs", "Applicants /leaderboard", "Interviews /interviews",
      "Insights /insights", "Benchmarks /benchmark", "Reports /reports", "Add CVs /upload", "Company profile /company", "Settings /settings"]);
  });
  it("manager adds rubrics and team after company profile", () => {
    expect(navFor("manager").find((g) => g.title === "Company")!.items.map((i) => i.label))
      .toEqual(["Company profile", "Rubrics", "Team", "Settings"]);
  });
  it("admin", () => {
    expect(flat("admin")).toEqual(["Companies /admin/companies", "Email outbox /admin/outbox", "Users /users", "Settings /settings"]);
    expect(flat("admin").some((x) => x.startsWith("Jobs"))).toBe(false);
    expect(flat("candidate").some((x) => x.startsWith("Benchmarks"))).toBe(false);
  });
});

describe("AppShell", () => {
  beforeEach(() => {
    queryClient.clear();
    vi.spyOn(api, "get").mockResolvedValue({ data: { unread: 0, items: [] } });
  });

  it("collapse persists and the rail keeps labels as tooltips", () => {
    const first = shell("recruiter");
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(localStorage.getItem("lires.sidebar")).toBe("collapsed");
    first.unmount();
    shell("recruiter");
    const link = screen.getByRole("link", { name: "Jobs" });
    expect(link).toHaveAttribute("title", "Jobs");
    expect(screen.getByRole("navigation", { name: "Main" }).closest("aside")).toHaveStyle({ width: "64px" });
  });

  it("prefetches a page on hover", () => {
    shell("recruiter");
    fireEvent.mouseEnter(screen.getByRole("link", { name: "Jobs" }));
    expect(prefetchJobs).toHaveBeenCalledTimes(1);
  });

  it("a long company name truncates without widening the sidebar", () => {
    const long = "Gulf Technology and Advanced Information Systems Solutions Holding Company W.L.L. Bahrain";
    shell("manager", long);
    expect(screen.getByText(long)).toHaveAttribute("title", long);
    expect(screen.getByRole("navigation", { name: "Main" }).closest("aside")).toHaveStyle({ width: "248px" });
  });

  it("marks the current page", () => {
    shell("recruiter");
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });
});

describe("refresh from anywhere", () => {
  it("the sidebar button and F5 reload the data on screen without reloading the app", () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { unread: 0 } });
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    shell("recruiter");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(inv).toHaveBeenCalledTimes(1);
    const f5 = new KeyboardEvent("keydown", { key: "F5", cancelable: true, bubbles: true });
    window.dispatchEvent(f5);
    expect(f5.defaultPrevented).toBe(true);
    expect(inv).toHaveBeenCalledTimes(2);
    const hard = new KeyboardEvent("keydown", { key: "F5", shiftKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(hard);
    expect(hard.defaultPrevented).toBe(false);  // Shift+F5 still reloads the whole app
  });
});
