import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { BoardJob } from "../api/types";
import { Empty, Icon, Loading } from "../components/ui";
import { useAuth } from "../lib/auth";
import { JobCard } from "./me/JobBoardPage";

/** Public job board (no sign-in). Applying needs a candidate account, so job cards lead to sign-in. */
export default function ApplyPage() {
  const { user, home } = useAuth();
  const [jobs, setJobs] = useState<BoardJob[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { api.get("/public/jobs").then((r) => setJobs(r.data.jobs)); }, []);
  const shown = (jobs || []).filter((j) => !q || `${j.title} ${j.company_name} ${j.key_skills.join(" ")}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="min-h-screen bg-background">
      <header className="h-16 px-gutter flex items-center justify-between bg-surface-container-lowest/90 border-b border-white/5">
        <Link to="/careers" className="flex items-center gap-space-sm"><img src="/favicon.svg" className="h-8 w-8" alt="" />
          <div><div className="text-headline-sm font-bold uppercase">LIRES Jobs</div><div className="font-mono text-label-sm text-primary uppercase tracking-wider">Open roles across companies</div></div></Link>
        <nav className="flex items-center gap-space-sm">
          {user ? <Link to={home} className="btn-primary h-8">Go to LIRES</Link> : <>
            <Link to="/login" className="btn-outline h-8">Sign in</Link>
            <Link to="/register" className="btn-emerald h-8 hidden sm:inline-flex">Create account</Link></>}
        </nav>
      </header>
      <main className="px-gutter py-space-lg max-w-[1280px] mx-auto flex flex-col gap-space-md">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-sm">
          <div><h1 className="text-headline-lg">Open roles</h1>
            <p className="text-body-sm text-on-surface-variant">Create one profile with your CV, then apply to any role in a click and follow every step.</p></div>
          <div className="flex items-center bg-surface-container-low px-space-sm rounded-lg gap-1 w-72">
            <Icon n="search" className="text-on-surface-variant" />
            <input className="bg-transparent outline-none h-[38px] w-full text-body-sm" placeholder="Title, skill or company" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {!jobs ? <Loading /> : shown.length === 0 ? <Empty icon="work_off" title="No open roles right now" /> : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-space-md">
            {shown.map((j) => <JobCard key={j.job_id} j={j} to={user?.role === "candidate" ? `/me/jobs/${j.job_id}` : `/login?next=${encodeURIComponent(`/me/jobs/${j.job_id}`)}`} />)}
          </div>
        )}
      </main>
    </div>
  );
}
