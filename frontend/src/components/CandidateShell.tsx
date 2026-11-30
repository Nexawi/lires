import { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { cls, initials } from "../lib/format";
import { AccountBanners } from "./AccountBanners";
import { NotificationBell } from "./NotificationBell";
import { Icon } from "./ui";

const NAV = [
  { to: "/me", label: "Dashboard", icon: "space_dashboard", end: true },
  { to: "/me/jobs", label: "Find Jobs", icon: "work" },
  { to: "/me/applications", label: "My Applications", icon: "assignment" },
  { to: "/me/profile", label: "Profile & CV", icon: "badge" },
];

export function CandidateShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.3)]">
        <div className="h-16 px-gutter flex items-center justify-between gap-space-md">
          <button onClick={() => nav("/me")} className="flex items-center gap-space-sm">
            <img src="/favicon.svg" alt="LIRES" className="h-8 w-8" />
            <div className="flex flex-col text-left">
              <span className="text-headline-sm tracking-tight uppercase font-bold">LIRES</span>
              <span className="font-mono text-label-sm text-primary uppercase tracking-wider">Candidate</span>
            </div>
          </button>
          <nav className="hidden md:flex items-center gap-space-xs">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => cls("flex items-center gap-1 px-space-md py-space-xs rounded-lg text-body-sm",
                  isActive ? "bg-surface-container-highest text-primary font-bold" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container")}>
                <Icon n={n.icon} className="text-base" />{n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-space-sm">
            <NotificationBell />
            <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-label-md font-bold" title={user?.name}>
              {initials(user?.name)}
            </div>
            <button title="Sign out" onClick={logout} className="btn-icon hover:text-error"><Icon n="logout" className="text-base" /></button>
          </div>
        </div>
        <nav className="md:hidden flex px-gutter gap-space-xs overflow-x-auto pb-space-xs">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cls("px-space-sm py-1 rounded font-mono text-label-md whitespace-nowrap",
                isActive ? "bg-surface-container-highest text-primary" : "text-on-surface-variant")}>{n.label}</NavLink>
          ))}
        </nav>
      </header>
      <AccountBanners />
      <main className="px-gutter py-space-lg max-w-[1280px] mx-auto">{children}</main>
    </div>
  );
}
