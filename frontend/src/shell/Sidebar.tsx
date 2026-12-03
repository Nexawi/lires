import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { keys } from "../api/keys";
import { useIsFetching } from "@tanstack/react-query";
import { useApi } from "../api/query";
import { refreshAll } from "./AppShell";
import { ROLE_LABEL, useAuth } from "../lib/auth";
import { cls, initials } from "../lib/format";
import { routePrefetch } from "../routes";
import { useTheme, type ThemeChoice } from "../theme/theme";
import { Icon } from "../ui";
import { LiresMark } from "./LiresMark";
import { activeItem, navFor } from "./nav";
import { NotificationsPanel, useUnread } from "./Notifications";

const THEMES: { v: ThemeChoice; icon: string; label: string }[] = [
  { v: "light", icon: "light_mode", label: "Light" },
  { v: "dark", icon: "dark_mode", label: "Dark" },
  { v: "system", icon: "computer", label: "System" },
];

const row = "flex h-8 items-center gap-3 rounded-control px-2.5 text-[14px] transition-colors";

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const { choice, setChoice } = useTheme();
  const unread = useUnread();
  const fetching = useIsFetching() > 0;
  const [notifOpen, setNotifOpen] = useState(false);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const isStaff = user?.role === "manager" || user?.role === "recruiter";
  const engine = useApi<{ active_engine?: string; reachable?: boolean }>(keys.engine(), "/engine-status",
    { enabled: user?.role === "admin" });

  useEffect(() => {
    if (!isStaff) return;
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (collapsed) onToggle(); setTimeout(() => search.current?.focus()); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [isStaff, collapsed, onToggle]);

  if (!user) return null;
  const active = activeItem(user.role, loc.pathname);
  const org = user.company?.name ?? (user.role === "admin" ? "Platform administration" : "Candidate");
  const submit = (e: FormEvent) => { e.preventDefault(); nav(`/leaderboard?q=${encodeURIComponent(q.trim())}`); };
  const llmOn = engine.data?.reachable && engine.data.active_engine?.startsWith("Ollama");

  return (
    <aside className="sticky top-0 flex h-screen shrink-0 flex-col bg-sidebar text-sidebar-ink transition-[width] duration-200 motion-reduce:transition-none"
      style={{ width: collapsed ? "64px" : "248px" }}>
      <div className={cls("flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10", collapsed ? "justify-center px-0" : "px-4")}>
        <LiresMark size={30} />
        {!collapsed && <div className="min-w-0">
          <div className="text-[15px] font-semibold tracking-[0.14em]">LIRES</div>
          <div title={org} className="truncate text-xs text-sidebar-muted">{org}</div>
        </div>}
      </div>

      {isStaff && !collapsed && (
        <form onSubmit={submit} className="px-3 pt-3" role="search">
          <label className="flex h-9 items-center gap-2 rounded-control bg-white/[0.07] px-2.5 text-sidebar-muted focus-within:bg-white/[0.12] focus-within:ring-1 focus-within:ring-sidebar-active">
            <Icon n="search" className="text-[18px]" />
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search candidates"
              placeholder="Search candidates" className="min-w-0 flex-1 bg-transparent text-[14px] text-sidebar-ink placeholder:text-sidebar-muted outline-none" />
            <kbd className="text-[11px] text-sidebar-muted">Ctrl K</kbd>
          </label>
        </form>
      )}

      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {navFor(user.role).map((g, gi) => (
          <div key={gi} className={cls(gi > 0 && "mt-3")}>
            {g.title && !collapsed && <div className="mb-1 px-2.5 text-xs font-medium text-sidebar-muted">{g.title}</div>}
            {g.title && collapsed && gi > 0 && <div className="mx-2.5 mb-2 border-t border-white/10" />}
            <ul className="flex flex-col gap-0.5">
              {g.items.map((it) => {
                const on = active === it.to;
                return (
                  <li key={it.to}>
                    <Link to={it.to} aria-current={on ? "page" : undefined} title={collapsed ? it.label : undefined}
                      aria-label={collapsed ? it.label : undefined}
                      onMouseEnter={() => routePrefetch[it.to]?.()} onFocus={() => routePrefetch[it.to]?.()}
                      className={cls(row, collapsed && "justify-center px-0",
                        on ? "bg-sidebar-active/[0.18] font-medium text-white" : "text-sidebar-ink/85 hover:bg-white/[0.07] hover:text-white")}>
                      <Icon n={it.icon} fill={on} className={cls("text-[20px]", on ? "text-sidebar-active" : "text-sidebar-muted")} />
                      {!collapsed && <span className="truncate">{it.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 px-3 py-2.5">
        <button type="button" onClick={() => setNotifOpen(true)} title={collapsed ? "Notifications" : undefined}
          aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
          className={cls(row, "w-full text-sidebar-ink/85 hover:bg-white/[0.07] hover:text-white", collapsed && "justify-center px-0")}>
          <span className="relative">
            <Icon n="notifications" className="text-[20px] text-sidebar-muted" fill={unread > 0} />
            {unread > 0 && collapsed && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-sidebar-active" />}
          </span>
          {!collapsed && <><span className="flex-1 text-left">Notifications</span>
            {unread > 0 && <span className="num rounded-full bg-sidebar-active px-1.5 text-xs font-semibold text-sidebar">{unread > 99 ? "99+" : unread}</span>}</>}
        </button>

        {user.role === "admin" && engine.data && !collapsed && (
          <div className="flex h-8 items-center gap-2 px-2.5 text-xs text-sidebar-muted">
            <span className={cls("h-2 w-2 rounded-full", llmOn ? "bg-positive" : "bg-flag-low")} />
            {llmOn ? "AI engine online" : "AI engine offline: rule-based scoring"}
          </div>
        )}

        <div className={cls("mt-1.5 flex items-center gap-2", collapsed && "flex-col")}>
          <div role="radiogroup" aria-label="Theme" className={cls("flex rounded-control bg-white/[0.07] p-0.5", collapsed && "flex-col")}>
            {THEMES.map((t) => (
              <button key={t.v} type="button" role="radio" aria-checked={choice === t.v} aria-label={`${t.label} theme`} title={`${t.label} theme`}
                onClick={() => setChoice(t.v)}
                className={cls("flex h-7 w-8 items-center justify-center rounded-[4px] transition-colors",
                  choice === t.v ? "bg-white/[0.16] text-white" : "text-sidebar-muted hover:text-white")}>
                <Icon n={t.icon} className="text-[16px]" />
              </button>
            ))}
          </div>
          {!collapsed && <span className="flex-1" />}
          <button type="button" onClick={() => refreshAll()} aria-label="Refresh" title="Refresh (F5)" aria-busy={fetching || undefined}
            className="flex h-8 w-8 items-center justify-center rounded-control text-sidebar-muted hover:bg-white/[0.07] hover:text-white">
            <Icon n="refresh" className={cls("text-[20px]", fetching && "motion-safe:animate-spin")} />
          </button>
          <button type="button" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-8 w-8 items-center justify-center rounded-control text-sidebar-muted hover:bg-white/[0.07] hover:text-white">
            <Icon n={collapsed ? "left_panel_open" : "left_panel_close"} className="text-[20px]" />
          </button>
        </div>

        <div className={cls("mt-2 flex items-center gap-2.5", collapsed && "flex-col")}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.12] text-xs font-semibold" aria-hidden>
            {initials(user.name)}
          </span>
          {!collapsed && <div className="min-w-0 flex-1">
            <div title={user.name} className="truncate text-[14px] font-medium">{user.name}</div>
            <div title={user.title || ROLE_LABEL[user.role]} className="truncate text-xs text-sidebar-muted">{user.title || ROLE_LABEL[user.role]}</div>
          </div>}
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out"
            className="flex h-8 w-8 items-center justify-center rounded-control text-sidebar-muted hover:bg-white/[0.07] hover:text-white">
            <Icon n="logout" className="text-[18px]" />
          </button>
        </div>
      </div>
      <NotificationsPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
    </aside>
  );
}
