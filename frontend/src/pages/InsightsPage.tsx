import { ReactNode, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { download } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import { ChartFrame, DataTable } from "../charts/ChartFrame";
import { JobsCompare, type JobRow } from "../charts/JobsCompare";
import { PipelineSankey } from "../charts/PipelineSankey";
import { SkillsMarket, type SkillRow } from "../charts/SkillsMarket";
import { toSankey } from "../charts/transforms";
import { useBatch } from "../lib/batch";
import { fmt } from "../lib/format";
import { Button, EmptyState, ErrorState, Icon, PageHeader, Segmented, Select, Skeleton } from "../ui";

type Kpis = { resumes_total: number; resumes_processed: number; mean_suitability: number | null; median_suitability: number | null;
  std_suitability: number | null; avg_car: number | null; best_car: number | null; high_match: number; recommended: number; threshold: number;
  avg_latency_s: number | null; failed: number };
type Dash = { kpis: Kpis; advisory: { skill: string; text: string } | null; flow: { source: string; target: string; value: number }[];
  by_job: JobRow[]; skills_heatmap: SkillRow[] };
type Scope = "job" | "all";

function Result({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
      <span className="text-sm text-ink-2">{label}</span>
      <span className="num text-2xl font-semibold leading-tight">{value}</span>
      <span className="text-sm text-ink-3">{note}</span>
    </div>
  );
}

/** Insights: how the hiring is going, for one job or the whole company. Person-to-person comparison is in Benchmarks. */
export default function InsightsPage() {
  const { job, jobs, loaded, setJobId } = useBatch();
  const [sp, setSp] = useSearchParams();
  const scope: Scope = sp.get("scope") === "all" || !job ? "all" : "job";
  const qs = scope === "job" && job ? `job_id=${job.job_id}` : "";
  const q = useApi<Dash>(keys.analytics(qs), `/analytics${qs ? `?${qs}` : ""}`, { enabled: loaded });
  const d = q.data;
  const k = d?.kpis;
  const graph = useMemo(() => toSankey(d?.flow ?? []), [d?.flow]);
  const setScope = (s: Scope) => { if (s === "all") sp.set("scope", "all"); else sp.delete("scope"); setSp(sp, { replace: true }); };
  const where = scope === "job" && job ? job.title : "all your jobs";

  const header = (
    <PageHeader title="Insights" summary={`How hiring is going for ${where}`}
      actions={<>
        <Segmented label="Scope" value={scope} onChange={setScope} options={[{ v: "job", label: "One job" }, { v: "all", label: "All jobs" }]} />
        {scope === "job" && job && <Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={job.job_id} onChange={(e) => setJobId(Number(e.target.value))}>
          {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}</Select>}
        <Button variant="ghost" icon="download" onClick={() => download(`/analytics/export.csv${qs ? `?${qs}` : ""}`, "LIRES_insights.csv")}>Export</Button>
      </>} />
  );
  if (q.isError) return <>{header}<ErrorState message="Insights couldn't be loaded." onRetry={() => q.refetch()} /></>;
  if (k && k.resumes_total === 0) return <>{header}<EmptyState icon="query_stats" title="No applications yet" hint="Insights appear once CVs are scored." /></>;

  return (
    <>
      {header}
      <section aria-label="Results" aria-busy={!k || undefined}
        className="mb-10 grid grid-cols-2 divide-line rounded-panel border border-line bg-surface lg:grid-cols-5 lg:divide-x [&>*]:border-line max-lg:[&>*]:border-b">
        {!k ? <><span role="status" className="sr-only">Loading</span>{[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex flex-col gap-2 px-5 py-4"><Skeleton w="60%" /><Skeleton w={64} h={26} /><Skeleton w="80%" /></div>)}</> : <>
          <Result label="Mean score" value={fmt(k.mean_suitability)} note={<>Median <span className="num">{fmt(k.median_suitability)}</span> · spread ±<span className="num">{fmt(k.std_suitability)}</span></>} />
          <Result label="Cost to ability" value={fmt(k.avg_car, 2)} note={<>BHD per point · best <span className="num">{fmt(k.best_car, 2)}</span></>} />
          <Result label="High-match finalists" value={k.high_match} note={<>Score 85 or more · <span className="num">{k.recommended}</span> at the pass mark</>} />
          <Result label="Evaluation time per CV" value={k.avg_latency_s == null ? "—" : `${fmt(k.avg_latency_s, 1)} s`} note={<><span className="num">{k.failed}</span> couldn't be read</>} />
          <Result label="CVs scored" value={<>{k.resumes_processed}<span className="text-lg text-ink-3"> / {k.resumes_total}</span></>} note={scope === "job" && job ? `Pass mark ${job.threshold}` : "Across every job"} />
        </>}
      </section>

      {d?.advisory && (
        <section aria-label="Talent advisory" className="mb-10 flex flex-wrap items-start gap-x-6 gap-y-3 rounded-panel border border-line bg-surface px-5 py-4">
          <Icon n="lightbulb" className="mt-0.5 text-[20px] text-flag-low" />
          <div className="min-w-0 flex-1">
            <h2 className="text-md font-semibold">Talent advisory</h2>
            <p className="mt-1 max-w-[80ch] text-base text-ink-2">{d.advisory.text}</p>
          </div>
          <Link to={`/leaderboard?q=${encodeURIComponent(d.advisory.skill)}`} className="self-center whitespace-nowrap text-accent hover:underline">Applicants with {d.advisory.skill}</Link>
        </section>
      )}

      <div className="flex flex-col gap-10">
        <ChartFrame title="Pipeline" loading={!d}
          summary="Where every application went: scored or not, against its job's pass mark, and the stage it is in now. Blue flows lead towards hiring."
          table={<DataTable caption="Pipeline flows" head={["From", "To", "Applications"]} rows={(d?.flow ?? []).map((f) => [f.source, f.target, f.value])} />}>
          {graph.links.length ? <PipelineSankey graph={graph} /> : <EmptyState icon="account_tree" title="Nothing in the pipeline yet" />}
        </ChartFrame>

        <ChartFrame title="Jobs side by side" loading={!d}
          summary={scope === "job" ? "Every job on the same scale; the one you're looking at is highlighted." : "Every job on the same scale."}
          table={<DataTable caption="Jobs side by side" head={["Job", "Applicants", "Average", "Best", "Middle half", "At pass mark"]}
            rows={(d?.by_job ?? []).map((j) => [j.title, j.applicants, fmt(j.avg_score), fmt(j.top_score), j.pool ? `${fmt(j.pool.p25)}–${fmt(j.pool.p75)}` : "—", j.recommended])} />}>
          {d?.by_job.length ? <JobsCompare rows={d.by_job} current={scope === "job" ? job?.job_id : null} /> : <EmptyState icon="work_off" title="No jobs yet" />}
        </ChartFrame>

        <ChartFrame title="Skills against the market" loading={!d} summary="Applicants' average strength in each required skill. Tick: market average; the number is the difference."
          table={<DataTable caption="Skills against the market" head={["Skill", "Applicants", "Market", "Difference"]}
            rows={(d?.skills_heatmap ?? []).map((s) => [s.skill, fmt(s.batch_avg), fmt(s.market_avg), `${s.delta > 0 ? "+" : ""}${fmt(s.delta)}`])} />}>
          <SkillsMarket rows={d?.skills_heatmap ?? []} />
        </ChartFrame>
      </div>
      <p className="mt-8 text-sm text-ink-3">To compare particular candidates with each other, the company and the market, use <Link to="/benchmark" className="text-accent hover:underline">Benchmarks</Link>.</p>
    </>
  );
}
