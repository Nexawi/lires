import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { keys } from "../../api/keys";
import { useQuery } from "@tanstack/react-query";
import type { BoardJob } from "../../api/types";
import { JobRow } from "../../components/JobRow";
import { EmptyState, ErrorState, Icon, Input, PageHeader, SkeletonText } from "../../ui";

export default function JobBoardPage() {
  const [q, setQ] = useState("");
  const [loc, setLoc] = useState("");
  const [args, setArgs] = useState({ q: "", loc: "" });
  useEffect(() => { const t = setTimeout(() => setArgs({ q, loc }), 250); return () => clearTimeout(t); }, [q, loc]);
  // unfiltered, it shares the cache entry the sidebar prefetches and the job pages read
  const filtered = !!(args.q || args.loc);
  const jobs = useQuery({
    queryKey: filtered ? [...keys.me.jobs(), args.q, args.loc] : keys.me.jobs(),
    queryFn: async () => (await api.get<{ jobs: BoardJob[] }>("/me/jobs", filtered ? { params: { q: args.q || undefined, location: args.loc || undefined } } : undefined)).data,
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader title="Find jobs" summary="Open roles from every company on LIRES. Applying sends your current CV to the AI for that job."
        actions={<>
          <label className="relative w-64"><Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
            <Input aria-label="Search jobs" placeholder="Title, skill or company" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" /></label>
          <Input aria-label="Location" placeholder="Location" value={loc} onChange={(e) => setLoc(e.target.value)} className="w-40" />
        </>} />
      {jobs.isError ? <ErrorState message="The job list couldn't be loaded." onRetry={() => jobs.refetch()} /> : (
        <div className="rounded-panel border border-line bg-surface">
          {jobs.isPending ? <div className="flex flex-col gap-6 p-5">{[0, 1, 2, 3].map((i) => <SkeletonText key={i} lines={3} />)}</div>
            : !jobs.data?.jobs.length ? <EmptyState icon="work_off" title="No open roles match your search" />
            : <ul className="divide-y divide-line">{jobs.data.jobs.map((j) => <JobRow key={j.job_id} j={j} to={`/me/jobs/${j.job_id}`} />)}</ul>}
        </div>
      )}
    </>
  );
}
