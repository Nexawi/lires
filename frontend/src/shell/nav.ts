import type { Role } from "../api/types";

export type NavItem = { label: string; to: string; icon: string };
export type NavGroup = { title?: string; items: NavItem[] };

const CANDIDATE: NavGroup[] = [{ items: [
  { label: "Overview", to: "/me", icon: "space_dashboard" },
  { label: "Find jobs", to: "/me/jobs", icon: "work" },
  { label: "Applications", to: "/me/applications", icon: "assignment" },
  { label: "Profile & CV", to: "/me/profile", icon: "badge" },
] }];

const staff = (manager: boolean): NavGroup[] => [
  { title: "Work", items: [
    { label: "Overview", to: "/analytics", icon: "space_dashboard" },
    { label: "Jobs", to: "/jobs", icon: "work" },
    { label: "Applicants", to: "/leaderboard", icon: "group" },
    { label: "Interviews", to: "/interviews", icon: "event" },
  ] },
  { title: "Analysis", items: [
    { label: "Insights", to: "/insights", icon: "insights" },
    { label: "Benchmarks", to: "/benchmark", icon: "compare_arrows" },
    { label: "Reports", to: "/reports", icon: "description" },
  ] },
  { title: "Tools", items: [{ label: "Add CVs", to: "/upload", icon: "upload_file" }] },
  { title: "Company", items: [
    { label: "Company profile", to: "/company", icon: "apartment" },
    ...(manager ? [{ label: "Rubrics", to: "/rubrics", icon: "tune" }, { label: "Team", to: "/users", icon: "manage_accounts" }] : []),
    { label: "Settings", to: "/settings", icon: "settings" },
  ] },
];

const ADMIN: NavGroup[] = [{ title: "Platform", items: [
  { label: "Companies", to: "/admin/companies", icon: "domain" },
  { label: "Email outbox", to: "/admin/outbox", icon: "outgoing_mail" },
  { label: "Users", to: "/users", icon: "group" },
  { label: "Settings", to: "/settings", icon: "settings" },
] }];

export function navFor(role: Role): NavGroup[] {
  if (role === "candidate") return CANDIDATE;
  if (role === "admin") return ADMIN;
  return staff(role === "manager");
}

/** Which nav item a path belongs to (detail pages light up their list's item). */
export function activeItem(role: Role, path: string): string | null {
  const items = navFor(role).flatMap((g) => g.items);
  const exact = items.find((i) => i.to === path);
  if (exact) return exact.to;
  if (path.startsWith("/candidates/")) return "/leaderboard";
  if (path.startsWith("/rubrics/")) return "/rubrics";
  const prefix = items.filter((i) => i.to !== "/me" && path.startsWith(i.to + "/")).sort((a, b) => b.to.length - a.to.length)[0];
  return prefix?.to ?? null;
}
