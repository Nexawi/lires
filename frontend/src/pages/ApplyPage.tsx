import { useState } from "react";
import { Link } from "react-router-dom";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import type { BoardJob } from "../api/types";
import { JobRow } from "../components/JobRow";
import { useAuth } from "../lib/auth";
import { LiresMark } from "../shell/LiresMark";
import { EmptyState, ErrorState, Icon, Input, SkeletonText } from "../ui";

/** Public job board (no sign-in). Applying needs a candidate account, so jobs lead to sign-in. */
export default function ApplyPage() {
  const { user, home } = useAuth();
  const q = useApi<{ jobs: BoardJob[] }>(keys.publicJobs(), "/public/jobs");
  const [term, setTerm] = useState("");
  const shown = (q.data?.jobs ?? []).filter((j) => !term || `${j.title} ${j.company_name} ${j.key_skills.join(" ")}`.toLowerCase().includes(term.toLowerCase()));

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-sidebar text-sidebar-ink">
        <div className="mx-auto flex h-16 max-w-[1080px] items-center justify-between px-6">
          <Link to="/careers" className="flex items-center gap-2.5"><LiresMark size={30} />
            <span className="text-[15px] font-semibold tracking-[0.14em]">LIRES</span>
            <span className="text-sm text-sidebar-muted">Open roles</span></Link>
          <nav className="flex items-center gap-2">
            {user ? <Link to={home} className="inline-flex h-9 items-center rounded-control bg-white/[0.12] px-3.5 text-base font-medium text-white hover:bg-white/20">Go to LIRES</Link> : <>
              <Link to="/login" className="inline-flex h-9 items-center rounded-control px-3.5 text-base font-medium text-sidebar-ink hover:bg-white/10">Sign in</Link>
              <Link to="/register" className="inline-flex h-9 items-center rounded-control bg-sidebar-active px-3.5 text-base font-medium text-sidebar">Create account</Link></>}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex max-w-[1080px] flex-col gap-5 px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">Open roles</h1>
            <p className="mt-1 text-base text-ink-2">Create one profile with your CV, then apply to any role and follow each step.</p>
          </div>
          <label className="relative w-72">
            <Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
            <Input aria-label="Search roles" placeholder="Title, skill or company" value={term} onChange={(e) => setTerm(e.target.value)} className="pl-9" />
          </label>
        </div>
        {q.isError ? <ErrorState message="The job list couldn't be loaded." onRetry={() => q.refetch()} />
          : <div className="rounded-panel border border-line bg-surface">
            {q.isPending ? <div className="flex flex-col gap-6 p-5">{[0, 1, 2, 3].map((i) => <SkeletonText key={i} lines={3} />)}</div>
              : shown.length === 0 ? <EmptyState icon="work_off" title={term ? "No roles match your search" : "No open roles right now"} />
              : <ul className="divide-y divide-line">{shown.map((j) => <JobRow key={j.job_id} j={j}
                  to={user?.role === "candidate" ? `/me/jobs/${j.job_id}` : `/login?next=${encodeURIComponent(`/me/jobs/${j.job_id}`)}`} />)}</ul>}
          </div>}
      </main>
    </div>
  );
}
