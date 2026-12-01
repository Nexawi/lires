import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { BoardJob } from "../../api/types";
import { Empty, Icon, Loading } from "../../components/ui";
import { date } from "../../lib/format";

export function JobCard({ j, to }: { j: BoardJob; to: string }) {
  return (
    <Link to={to} className="card min-w-0 hover:bg-surface-container flex flex-col gap-space-sm transition-colors">
      <div className="flex items-start justify-between gap-space-sm">
        <div className="min-w-0">
          <h3 className="text-headline-sm truncate">{j.title}</h3>
          <p className="text-body-sm text-on-surface-variant">{j.company_name}{j.company_industry ? ` · ${j.company_industry}` : ""}</p>
        </div>
        {j.applied && <span className="chip-emerald whitespace-nowrap"><Icon n="check" className="text-sm" />Applied</span>}
      </div>
      <div className="flex flex-wrap gap-space-sm font-mono text-label-sm text-on-surface-variant">
        <span className="flex items-center gap-1"><Icon n="location_on" className="text-sm" />{j.location || j.company_location || "—"}</span>
        <span className="flex items-center gap-1"><Icon n="schedule" className="text-sm" />{j.employment_type || "Full-time"}</span>
        {j.min_experience ? <span>{j.min_experience}+ yrs</span> : null}
        <span>Posted {date(j.posted)}</span>
      </div>
      <div className="flex flex-wrap gap-1">{j.key_skills.slice(0, 6).map((s) => <span key={s} className="chip-neutral">{s}</span>)}</div>
    </Link>
  );
}

export default function JobBoardPage() {
  const [jobs, setJobs] = useState<BoardJob[] | null>(null);
  const [q, setQ] = useState("");
  const [loc, setLoc] = useState("");
  useEffect(() => {
    const t = setTimeout(() => api.get("/me/jobs", { params: { q: q || undefined, location: loc || undefined } }).then((r) => setJobs(r.data.jobs)), 250);
    return () => clearTimeout(t);
  }, [q, loc]);

  return (
    <div className="flex flex-col gap-space-md">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-sm">
        <div><span className="label">Job board</span><h1 className="text-headline-lg">Find your next role</h1></div>
        <div className="flex flex-col sm:flex-row gap-space-sm w-full md:w-auto">
          <div className="flex items-center bg-surface-container-low px-space-sm rounded-lg gap-1 w-full sm:w-64">
            <Icon n="search" className="text-on-surface-variant" />
            <input className="bg-transparent outline-none h-[38px] w-full text-body-sm" placeholder="Title, skill or company" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <input className="input w-full sm:w-40" placeholder="Location" value={loc} onChange={(e) => setLoc(e.target.value)} />
        </div>
      </div>
      {!jobs ? <Loading /> : jobs.length === 0 ? <Empty icon="work_off" title="No open roles match your search" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-space-md">
          {jobs.map((j) => <JobCard key={j.job_id} j={j} to={`/me/jobs/${j.job_id}`} />)}
        </div>
      )}
    </div>
  );
}
