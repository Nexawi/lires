/** Route guards: each role sees only its own area; anything else sends the person to their home page. */
import { ReactNode } from "react";
import { Navigate, Outlet } from "react-router-dom";
import type { Role } from "../api/types";
import { useAuth } from "../lib/auth";
import { BatchProvider } from "../lib/batch";
import { PageSkeleton } from "../ui";
import { AppShell } from "./AppShell";

export const STAFF: Role[] = ["manager", "recruiter"];
export const M: Role[] = ["manager"];

/** Signed-in layout. Each role gets its own shell; anything outside a role's area sends them to their home. */
export function AppLayout({ roles }: { roles: Role[] }) {
  const { user, loading, home } = useAuth();
  if (loading) return <div className="mx-auto max-w-[1320px] p-8"><PageSkeleton variant="dashboard" /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!roles.includes(user.role)) return <Navigate to={home} replace />;
  if (user.role === "candidate") return <AppShell><Outlet /></AppShell>;
  return <BatchProvider><AppShell><Outlet /></AppShell></BatchProvider>;
}

export function Only({ children, roles }: { children: ReactNode; roles: Role[] }) {
  const { user, home } = useAuth();
  if (user && !roles.includes(user.role)) return <Navigate to={home} replace />;
  return <>{children}</>;
}

export function Fallback() {
  const { user, loading, home } = useAuth();
  if (loading) return <div className="mx-auto max-w-[1320px] p-8"><PageSkeleton variant="dashboard" /></div>;
  return <Navigate to={user ? home : "/login"} replace />;
}
