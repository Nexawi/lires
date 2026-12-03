import { ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import { useAuth } from "../lib/auth";
import { date, firstName } from "../lib/format";
import { Button, type Column, EmptyState, ErrorState, Icon, PageHeader, RangeBar, Section, Skeleton, Sparkline, Table, Truncate } from "../ui";
import { ApplicantPanel } from "./staff/shared";

type Waiting = { application_id: number; candidate_id: number; candidate_name: string; job_id: number; job_title: string;
  score: number | null; band: [number, number] | null; median: number | null; submitted_at: string };
type Dash = {
  kpis: { resumes_total: number };
  applicants_per_week: { week: string; start: string; count: number }[];
  overview: { new_this_week: number; interviews_next_7d: number; above_range: number; needs_attention: Waiting[] } | null;
};

const days = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
const waited = (iso: string) => { const d = days(iso); return d === 0 ? "today" : d === 1 ? "1 day" : `${d} days`; };

/** One figure in the line under the title: a number and what it counts, optionally linked. */
function Figure({ value, label, to, children }: { value: number; label: string; to?: string; children?: ReactNode }) {
  const body = <><span className="num text-lg font-semibold text-ink">{value}</span> <span>{label}</span></>;
  return (
    <span data-figure className="inline-flex items-center gap-2">
      {to ? <Link to={to} className="hover:text-accent">{body}</Link> : <span>{body}</span>}
      {children}
    </span>
  );
}

/** Overview: who is waiting for a review, with this week's three figures above it. Charts live in Benchmarks. */
export default function AnalyticsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const q = useApi<Dash>(keys.analytics(""), "/analytics");
  const [open, setOpen] = useState<{ id: number; name: string } | null>(null);
  const first = firstName(user?.name);

  const header = <PageHeader title={first ? `Good to see you, ${first}` : "Overview"} summary={`Across all your jobs · ${date(new Date().toISOString())}`}
    actions={<><Button icon="upload" onClick={() => nav("/upload")}>Add CVs</Button><Button variant="primary" onClick={() => nav("/leaderboard")}>Applicants</Button></>} />;

  if (q.isError) return <>{header}<ErrorState message="The overview couldn't be loaded." onRetry={() => q.refetch()} /></>;
  const d = q.data;
  const o = d?.overview;
  if (d && (!o || d.kpis.resumes_total === 0)) return (
    <>{header}<EmptyState icon="query_stats" title="No applications yet"
      hint="When candidates apply or your team adds CVs, the overview shows who is waiting for a review."
      action={<Button variant="primary" onClick={() => nav("/upload")}>Add CVs</Button>} /></>);

  const weekly = d?.applicants_per_week.map((w) => w.count) ?? [];
  const columns: Column<Waiting>[] = [
    { id: "cand", header: "Candidate", cell: (w) => (
      <div className="min-w-0 py-1.5"><Truncate text={w.candidate_name} className="font-medium" max="280px" />
        <Truncate text={w.job_title} className="text-sm text-ink-3" max="280px" /></div>) },
    { id: "score", header: "Score against the job's pool", width: "42%", cell: (w) =>
      <RangeBar mode="pool" label={`${w.candidate_name} score`} value={w.score} band={w.band} median={w.median} /> },
    { id: "wait", header: "Waiting", align: "right", cell: (w) => waited(w.submitted_at) },
  ];

  return (
    <>
      {header}
      <section aria-label="This week" aria-busy={!o || undefined} className="mb-8 flex min-h-[32px] flex-wrap items-center gap-x-8 gap-y-2 border-b border-line pb-5 text-base text-ink-2">
        {!o ? <><span role="status" className="sr-only">Loading</span><Skeleton w={180} h={20} /><Skeleton w={220} h={20} /><Skeleton w={240} h={20} /></> : <>
          <Figure value={o.new_this_week} label="new applicants this week">
            <Sparkline values={weekly} labels={d!.applicants_per_week.map((w) => `week of ${date(w.start)}`)} label="Applicants per week, last 8 weeks" width={88} height={24} />
          </Figure>
          <Figure value={o.interviews_next_7d} label={o.interviews_next_7d === 1 ? "interview in the next 7 days" : "interviews in the next 7 days"} to="/interviews" />
          <Figure value={o.above_range} label="above their job's range" to="/leaderboard?sort=rank" />
        </>}
      </section>

      <Section title="Needs your attention" aside="Waiting for a review, oldest first">
        <Table columns={columns} rows={o?.needs_attention ?? []} rowKey={(w) => w.application_id} loading={!o} skeletonRows={5} caption="Applications waiting for a review"
          selectedKey={open?.id ?? null} onRowClick={(w) => setOpen({ id: w.application_id, name: w.candidate_name })}
          empty={<EmptyState icon="task_alt" title="Nothing is waiting for a review" />} />
      </Section>
      <p className="mt-6 flex items-center gap-1.5 text-sm text-ink-3"><Icon n="insights" className="text-[16px]" />
        <span>Key figures, the pipeline, jobs side by side and skills against the market are in <Link to="/insights" className="text-accent hover:underline">Insights</Link>.</span></p>
      <ApplicantPanel id={open?.id ?? null} name={open?.name ?? ""} onClose={() => setOpen(null)} />
    </>
  );
}
