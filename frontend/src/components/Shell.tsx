import { ReactNode, useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { Role } from "../api/types";
import { ROLE_LABEL, useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { cls, initials } from "../lib/format";
import { AccountBanners } from "./AccountBanners";
import { NotificationBell } from "./NotificationBell";
import { Icon } from "./ui";

export const NAV: { to: string; label: string; roles: Role[] }[] = [
  { to: "/admin/companies", label: "Companies", roles: ["admin"] },
  { to: "/analytics", label: "Analytics & Insights", roles: ["manager", "recruiter"] },
  { to: "/jobs", label: "Job Postings", roles: ["manager", "recruiter"] },
  { to: "/leaderboard", label: "Candidate Leaderboard", roles: ["manager", "recruiter"] },
  { to: "/interviews", label: "Interviews", roles: ["manager", "recruiter"] },
  { to: "/upload", label: "Resume Upload", roles: ["manager", "recruiter"] },
  { to: "/benchmark", label: "Benchmarking", roles: ["manager", "recruiter"] },
  { to: "/reports", label: "Evaluation Reports", roles: ["manager", "recruiter"] },
  { to: "/rubrics", label: "Rubrics & Job Setup", roles: ["manager"] },
  { to: "/company", label: "Company Profile", roles: ["manager", "recruiter"] },
  { to: "/users", label: "Users", roles: ["admin", "manager"] },
  { to: "/admin/outbox", label: "Email Outbox", roles: ["admin"] },
  { to: "/settings", label: "Settings", roles: ["admin", "manager", "recruiter"] },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout, can, home } = useAuth();
  const { jobs, job, setJobId } = useBatch();
  const staff = can("manager", "recruiter");
  const nav = useNavigate();
  const loc = useLocation();
  const [engine, setEngine] = useState<{ active_engine?: string; reachable?: boolean }>({});
  const [batchOpen, setBatchOpen] = useState(false);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {  // cheap cached endpoint; refreshed when leaving/entering Settings (where it can change)
    api.get("/engine-status").then((r) => setEngine(r.data)).catch(() => {});
  }, [loc.pathname === "/settings"]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const llmOn = engine.reachable && engine.active_engine?.startsWith("Ollama");

  return (
    <div className="min-h-screen bg-background">
      <header className="fixed top-0 inset-x-0 z-50 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.3)]">
        <div className="h-16 w-full px-gutter flex items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-lg flex-shrink-0">
            <button onClick={() => nav(home)} className="flex items-center gap-space-sm">
              <img src="/favicon.svg" alt="LIRES" className="h-8 w-8" />
              <div className="flex flex-col text-left">
                <span className="text-headline-sm tracking-tight text-on-surface uppercase font-bold">LIRES</span>
                <span className="font-mono text-label-sm text-primary uppercase tracking-wider truncate max-w-[180px]">{user?.company?.name || "Platform Administration"}</span>
              </div>
            </button>
            {staff && <div className="h-7 w-px bg-surface-variant hidden xl:block" />}
            {staff && <div className="relative hidden xl:block">
              <button onClick={() => setBatchOpen((v) => !v)}
                className="flex items-center gap-space-sm bg-surface-container-low px-space-md py-space-xs rounded-lg hover:bg-surface-container">
                <span className="label">Active Batch</span>
                <span className="text-headline-sm text-on-surface max-w-[220px] truncate">{job?.title || "No job postings"}</span>
                {job && <span className="font-mono text-label-sm px-space-xs py-0.5 rounded bg-surface-container-high text-on-surface-variant">{job.code}</span>}
                {job && <span className="pill bg-secondary-container/30 text-secondary text-label-sm">{job.applicant_count ?? 0} applicants</span>}
                <Icon n="arrow_drop_down" className="text-on-surface-variant" />
              </button>
              {batchOpen && (
                <div className="absolute mt-1 w-[420px] bg-[#374151] rounded-lg p-1 shadow-[0_10px_25px_-5px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.1)] z-50">
                  {jobs.map((j) => (
                    <button key={j.job_id} onClick={() => { setJobId(j.job_id); setBatchOpen(false); }}
                      className={cls("w-full flex items-center justify-between gap-2 px-space-sm py-space-sm rounded text-left hover:bg-white/5",
                        j.job_id === job?.job_id && "bg-white/10")}>
                      <span className="text-body-md text-on-surface truncate">{j.title}</span>
                      <span className="font-mono text-label-sm text-on-surface-variant whitespace-nowrap">{j.code} · {j.applicant_count} · {j.status}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>}
          </div>

          {staff ? <form className="flex-1 max-w-xl mx-auto hidden md:block"
            onSubmit={(e) => { e.preventDefault(); nav(`/leaderboard?q=${encodeURIComponent(q)}`); }}>
            <div className="w-full flex items-center bg-surface-container-low px-space-md py-space-xs rounded-lg gap-space-sm focus-within:ring-1 focus-within:ring-primary">
              <Icon n="search" className="text-on-surface-variant text-lg" />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)}
                className="w-full bg-transparent border-0 outline-none text-on-surface placeholder:text-outline text-body-sm"
                placeholder="Search candidates, skills, titles…" />
              <kbd className="font-mono text-label-sm text-on-surface-variant bg-surface-container-high px-space-xs py-0.5 rounded">⌘K</kbd>
            </div>
          </form> : <div className="flex-1" />}

          <div className="flex items-center gap-space-md flex-shrink-0">
            {staff && <button className="btn-primary" onClick={() => nav("/upload")}>
              <Icon n="upload_file" className="text-lg" /><span className="hidden sm:inline">Batch Upload</span>
            </button>}
            <NotificationBell />
            <div className="h-7 w-px bg-surface-variant hidden md:block" />
            <div className="flex items-center gap-space-sm">
              <div className="flex-col text-right hidden lg:flex">
                <span className="text-headline-sm text-on-surface font-semibold">{user?.name}</span>
                <span className="font-mono text-label-sm text-on-surface-variant">{user?.title || (user && ROLE_LABEL[user.role])}</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container ring-1 ring-primary/40 flex items-center justify-center text-label-md font-bold">
                {initials(user?.name)}
              </div>
              <button title="Sign out" onClick={logout} className="btn-icon hover:text-error"><Icon n="logout" className="text-base" /></button>
            </div>
          </div>
        </div>

        <nav className="w-full px-gutter bg-surface-container-lowest/70 flex items-center gap-space-xs overflow-x-auto">
          {NAV.filter((n) => user && n.roles.includes(user.role)).map((n) => (
            <NavLink key={n.to} to={n.to}
              className={({ isActive }) => cls("px-space-md py-space-sm rounded-t-lg text-body-sm transition-all whitespace-nowrap",
                isActive || (n.to === "/reports" && loc.pathname.startsWith("/reports"))
                  ? "bg-surface-container-highest text-primary font-bold shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container")}>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="w-full px-gutter bg-surface-container-low/50 py-space-xs flex items-center justify-between text-on-surface-variant">
          <div className="flex items-center gap-space-md overflow-x-auto font-mono text-label-sm">
            <span className="flex items-center gap-space-xs">
              <Icon n="neurology" className="text-sm text-primary" />
              <span className="text-on-surface">Engine:</span>
              <span className={llmOn ? "text-primary-fixed-dim" : "text-tertiary"}>{engine.active_engine || "checking…"}</span>
            </span>
            <span className="text-outline-variant">•</span>
            <span className="flex items-center gap-space-xs">
              <span className={cls("w-1.5 h-1.5 rounded-full", llmOn ? "bg-secondary" : "bg-tertiary")} />
              {llmOn ? "Ollama connected" : "LLM offline — deterministic fallback"}
            </span>
            <span className="text-outline-variant hidden sm:inline">•</span>
            <span className="hidden sm:flex items-center gap-space-xs"><Icon n="shield" className="text-sm text-tertiary" />Audit: compliance logged · Advisory only</span>
          </div>
          <div className="flex items-center gap-space-sm">
            {staff && <>
            <span className="font-mono text-label-sm uppercase hidden md:inline text-outline">Quick View:</span>
            <button onClick={() => nav("/leaderboard?min_score=85")} className="px-space-sm py-0.5 rounded bg-surface-container-high hover:bg-surface-bright text-on-surface font-mono text-label-sm">Top Match ≥85</button>
            <button onClick={() => nav("/leaderboard?status=evaluated")} className="px-space-sm py-0.5 rounded bg-surface-container hover:bg-surface-bright font-mono text-label-sm">Pending Review</button>
            {can("manager") && <button onClick={() => nav("/leaderboard?status=failed")} className="px-space-sm py-0.5 rounded bg-surface-container hover:bg-surface-bright font-mono text-label-sm">Failed Parses</button>}
            </>}
          </div>
        </div>
      </header>
      <main className="relative w-full pt-[132px] pb-space-xl"><AccountBanners />{children}</main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, chips, actions }: { eyebrow?: ReactNode; title: string; chips?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-low p-space-md rounded-xl">
      <div className="flex flex-col gap-space-xs min-w-0">
        {eyebrow && <div className="flex items-center gap-space-sm flex-wrap font-mono text-label-sm text-on-surface-variant">{eyebrow}</div>}
        <div className="flex items-center gap-space-sm flex-wrap">
          <h1 className="text-headline-lg text-on-surface tracking-tight">{title}</h1>
          {chips}
        </div>
      </div>
      {actions && <div className="flex items-center gap-space-sm flex-wrap">{actions}</div>}
    </div>
  );
}
