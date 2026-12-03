import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { download } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import type { Application, CompareResponse } from "../api/types";
import { ChartFrame, DataTable } from "../charts/ChartFrame";
import { CriteriaMultiples } from "../charts/CriteriaMultiples";
import { PoolStrip } from "../charts/PoolStrip";
import { carScatter, criteriaMatrix, toStrip } from "../charts/transforms";
import { ValueScatter } from "../charts/ValueScatter";
import { useBatch } from "../lib/batch";
import { fmt } from "../lib/format";
import { percentile, poolStats } from "../lib/stats";
import { Button, EmptyState, ErrorState, IconButton, PageHeader, PageSkeleton, Select, SeriesMark } from "../ui";

type Analytics = {
  funnel: { stage: string; hint: string; count: number; pct: number }[];
  skills_heatmap: { skill: string; weight: number; batch_avg: number; market_avg: number; delta: number; prevalence: number }[];
};
type MarketRow = { job_title: string; skill_name: string | null; p25_salary: number | null; p75_salary: number | null; avg_salary: number | null };

export default function BenchmarkPage() {
  const { job, jobs, loaded, setJobId } = useBatch();
  const [sp, setSp] = useSearchParams();
  const requested = (sp.get("ids") || "").split(",").map(Number).filter(Boolean);
  const ids = requested.slice(0, 4);
  const jobId = job?.job_id ?? null;

  const list = useApi<{ items: Application[] }>(keys.applicants(jobId, "per_page=200&sort=rank"), `/applications?job_id=${jobId}&per_page=200&sort=rank`, { enabled: !!job });
  const cmp = useApi<CompareResponse>(keys.compare(ids), `/compare?ids=${ids.join(",")}`, { enabled: ids.length >= 2 });
  const an = useApi<Analytics>(keys.analytics(`job_id=${jobId}`), `/analytics?job_id=${jobId}`, { enabled: !!job });
  const mk = useApi<{ items: MarketRow[] }>([...keys.benchmarks(), job?.title ?? ""], `/benchmarks?job_title=${encodeURIComponent(job?.title ?? "")}`, { enabled: !!job });

  // compared candidates from another job: show that job's pool
  const cmpJob = cmp.data?.pool?.job_id;
  useEffect(() => { if (cmpJob && jobId && cmpJob !== jobId && jobs.some((j) => j.job_id === cmpJob)) setJobId(cmpJob); }, [cmpJob]); // eslint-disable-line react-hooks/exhaustive-deps

  const scored = useMemo(() => (list.data?.items ?? []).filter((a) => a.suitability_score !== null && a.status !== "withdrawn"), [list.data]);
  const names = useMemo(() => {
    const n: Record<number, string> = {};
    for (const a of [...(list.data?.items ?? []), ...(cmp.data?.items ?? [])]) n[a.application_id] = a.candidate?.name ?? `#${a.application_id}`;
    return n;
  }, [list.data, cmp.data]);
  const strip = useMemo(() => toStrip(scored.map((a) => ({ id: a.application_id, score: a.suitability_score })), ids), [scored, ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const matrix = useMemo(() => (cmp.data ? criteriaMatrix(cmp.data) : []), [cmp.data]);
  const scatter = useMemo(() => carScatter(scored.map((a) => ({ id: a.application_id, score: a.suitability_score, expected_salary: a.salary_used, car: a.cost_to_ability_ratio }))), [scored]);
  const carStats = poolStats(scored.map((a) => a.cost_to_ability_ratio));
  const marketRow = mk.data?.items.find((r) => !r.skill_name && r.p25_salary && r.p75_salary);
  const cmpMarket = cmp.data?.items[0]?.benchmark?.market;
  const market = marketRow ? { p25: marketRow.p25_salary!, p75: marketRow.p75_salary! }
    : cmpMarket?.salary_p25 ? { p25: cmpMarket.salary_p25, p75: cmpMarket.salary_p75 } : null;

  const setIds = (next: number[]) => { if (next.length) sp.set("ids", next.join(",")); else sp.delete("ids"); setSp(sp, { replace: true }); };

  if (!job) return !loaded ? <PageSkeleton variant="dashboard" /> : <><PageHeader title="Benchmarks" /><EmptyState icon="work_off" title="No jobs yet" /></>;

  const order = [...strip.points].sort((a, b) => b.score - a.score);
  const scoreValues = scored.map((a) => a.suitability_score);
  const compared = ids.filter((id) => names[id]);
  const addable = scored.filter((a) => !ids.includes(a.application_id));

  return (
    <>
      <PageHeader title="Benchmarks" summary={<>{job.title} · <span className="num">{scored.length}</span> scored applicants</>}
        actions={<>
          <Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={job.job_id} onChange={(e) => { setJobId(Number(e.target.value)); setIds([]); }}>
            {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}
          </Select>
          <Button variant="ghost" icon="download" onClick={() => ids.length >= 2
            ? download(`/compare/export.csv?ids=${ids.join(",")}`, "comparison.csv")
            : download(`/analytics/export.csv?job_id=${job.job_id}`, "benchmarks.csv")}>Export</Button>
        </>} />

      <div className="mb-8 flex flex-wrap items-center gap-2" aria-label="Compared candidates" role="group">
        {compared.map((id, i) => (
          <span key={id} className="inline-flex h-8 items-center gap-2 rounded-control border border-line bg-surface pl-2.5 pr-1 text-base">
            <SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={11} /><span title={names[id]} className="max-w-[200px] truncate">{names[id]}</span>
            <IconButton icon="close" label={`Remove ${names[id]}`} className="h-6 w-6" onClick={() => setIds(ids.filter((x) => x !== id))} />
          </span>
        ))}
        {ids.length < 4 && addable.length > 0 && (
          <Select aria-label="Add a candidate to compare" className="w-auto min-w-[14rem] max-w-[22rem]" value="" onChange={(e) => e.target.value && setIds([...ids, Number(e.target.value)])}>
            <option value="">{ids.length ? "Add a candidate…" : "Compare candidates…"}</option>
            {addable.map((a) => <option key={a.application_id} value={a.application_id}>{names[a.application_id]} · {fmt(a.suitability_score)}</option>)}
          </Select>
        )}
        {requested.length > 4 && <span className="text-sm text-ink-2">Showing the first 4 candidates</span>}
        {ids.length === 1 && <span className="text-sm text-ink-3">Add one more to compare criteria</span>}
      </div>

      {list.isError ? <ErrorState message="The applicant pool couldn't be loaded." onRetry={() => list.refetch()} /> : (
        <div className="flex flex-col gap-10">
          <ChartFrame title="Where they sit in the pool" loading={list.isPending}
            summary={strip.stats ? <>Each dot is one applicant. Shaded: the middle half of the pool (<span className="num">{strip.stats.p25}–{strip.stats.p75}</span>); tick: the median.</>
              : "Each dot is one applicant. A range needs at least four scored applicants."}
            table={<DataTable caption="Applicants by score" head={["Applicant", "Score", "Percentile"]}
              rows={order.map((p) => [names[p.id] ?? `#${p.id}`, fmt(p.score), strip.stats ? `${percentile(p.score, scoreValues)}` : "—"])} />}>
            {strip.points.length ? <PoolStrip points={strip.points} stats={strip.stats} names={names} />
              : <EmptyState icon="query_stats" title="No scored applicants yet" />}
          </ChartFrame>

          <ChartFrame title="Criteria side by side" loading={ids.length >= 2 && cmp.isPending}
            summary={cmp.data && !cmp.data.insights.same_job ? "These candidates applied for different jobs, so each criterion's range isn't shown."
              : "Heaviest criteria first. Shaded: the middle half of the pool for that criterion."}
            table={matrix.length ? <DataTable caption="Criterion scores" head={["Criterion", "Weight", ...matrix[0].values.map((v) => names[v.id] ?? "—"), "Pool range"]}
              rows={matrix.map((r) => [r.criterion, `${r.weight}%`, ...r.values.map((v) => fmt(v.value)), r.band ? `${fmt(r.band[0])}–${fmt(r.band[1])}` : "—"])} />
              : <p className="text-base text-ink-2">Choose two to four candidates to compare.</p>}>
            {cmp.isError ? <ErrorState message="This comparison couldn't be loaded." onRetry={() => cmp.refetch()} />
              : matrix.length ? <CriteriaMultiples rows={matrix} names={names} />
              : <p className="text-base text-ink-2">Choose two to four candidates above to compare them criterion by criterion. You can also select them on <Link to="/leaderboard" className="text-accent hover:underline">Applicants</Link>.</p>}
          </ChartFrame>

          <ChartFrame title="Value for money" loading={list.isPending}
            summary={<>Score against the salary used for cost to ability. Dashed lines: equal cost per point at the pool's quartiles
              {carStats && <> (<span className="num">{fmt(carStats.p25, 1)}, {fmt(carStats.median, 1)} and {fmt(carStats.p75, 1)}</span> BHD per point)</>}; points under a line are better value.
              {market && " Shaded: the market salary range for this role."}</>}
            aside={scatter.skipped > 0 ? <span className="text-sm text-ink-3">{scatter.skipped} without a salary not shown</span> : undefined}
            table={<DataTable caption="Value for money" head={["Applicant", "Score", "Salary (BHD)", "BHD per point"]}
              rows={[...scatter.points].sort((a, b) => a.car - b.car).map((p) => [names[p.id] ?? `#${p.id}`, fmt(p.x), fmt(p.y, 0), fmt(p.car, 2)])} />}>
            {scatter.points.length ? <ValueScatter points={scatter.points} selected={ids} names={names} market={market}
              carLines={carStats ? [{ car: carStats.p25, label: `${fmt(carStats.p25, 1)}/pt` }, { car: carStats.median, label: `${fmt(carStats.median, 1)}/pt` }, { car: carStats.p75, label: `${fmt(carStats.p75, 1)}/pt` }] : []} />
              : <EmptyState icon="scatter_plot" title="No applicants with a salary yet" />}
          </ChartFrame>

          <div className="grid gap-10 xl:grid-cols-2">
            <ChartFrame title="Pipeline" loading={an.isPending} summary="How far applicants for this job have moved."
              table={<DataTable caption="Pipeline" head={["Stage", "Applicants", "Share"]} rows={(an.data?.funnel ?? []).map((f) => [f.stage, f.count, `${fmt(f.pct)}%`])} />}>
              <ul className="flex flex-col gap-3" aria-label="Pipeline stages">
                {(an.data?.funnel ?? []).map((f) => (
                  <li key={f.stage} className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)_44px] items-center gap-4">
                    <span className="truncate text-base" title={f.hint}>{f.stage}</span>
                    <span className="h-2.5 rounded-full bg-track"><span className="block h-full rounded-full bg-accent" style={{ width: `${f.pct}%` }} /></span>
                    <span className="num text-right">{f.count}</span>
                  </li>
                ))}
              </ul>
            </ChartFrame>
            <ChartFrame title="Skills against the market" loading={an.isPending} summary="Average strength per required skill. Tick: market average."
              table={<DataTable caption="Skills against the market" head={["Skill", "Applicants", "Market", "Difference"]}
                rows={(an.data?.skills_heatmap ?? []).map((s) => [s.skill, fmt(s.batch_avg), fmt(s.market_avg), `${s.delta > 0 ? "+" : ""}${fmt(s.delta)}`])} />}>
              {an.data?.skills_heatmap.length ? (
                <ul className="flex flex-col gap-3">
                  {an.data.skills_heatmap.map((s) => (
                    <li key={s.skill} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_64px] items-center gap-4">
                      <span className="truncate text-base" title={s.skill}>{s.skill}</span>
                      <span role="img" aria-label={`${s.skill}: applicants ${fmt(s.batch_avg)}, market ${fmt(s.market_avg)}`} className="relative block h-[14px]">
                        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-track" />
                        <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink-3/70" style={{ width: `${Math.min(100, s.batch_avg)}%` }} />
                        <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-median" style={{ left: `${Math.min(100, s.market_avg)}%` }} />
                      </span>
                      <span className="num text-right text-sm text-ink-2">{s.delta > 0 ? "+" : ""}{fmt(s.delta)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-base text-ink-2">This job has no rubric skills to compare yet.</p>}
            </ChartFrame>
          </div>
        </div>
      )}
    </>
  );
}
