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
import { HeadToHead } from "../charts/HeadToHead";
import { headToHead, skillsMatrix } from "../charts/levelDetail";
import { LevelsChart, levelsOf, signed } from "../charts/Levels";
import { LevelsDetail } from "../charts/LevelsDetail";
import { SkillsMatrix } from "../charts/SkillsMatrix";
import { useBatch } from "../lib/batch";
import { fmt } from "../lib/format";
import { ordinal, percentile, poolStats } from "../lib/stats";
import { Button, EmptyState, ErrorState, IconButton, PageHeader, PageSkeleton, Select, SeriesMark, SkeletonTable } from "../ui";

type MarketRow = { job_title: string; skill_name: string | null; p25_salary: number | null; p75_salary: number | null; avg_salary: number | null };

export default function BenchmarkPage() {
  const { job, jobs, loaded, setJobId } = useBatch();
  const [sp, setSp] = useSearchParams();
  const requested = (sp.get("ids") || "").split(",").map(Number).filter(Boolean);
  const ids = requested.slice(0, 4);
  const jobId = job?.job_id ?? null;

  const list = useApi<{ items: Application[] }>(keys.applicants(jobId, "per_page=200&sort=rank"), `/applications?job_id=${jobId}&per_page=200&sort=rank`, { enabled: !!job });
  const cmp = useApi<CompareResponse>(keys.compare(ids), `/compare?ids=${ids.join(",")}`, { enabled: ids.length >= 2 });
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
  const shown = useMemo(() => cmp.data?.items.slice(0, 4) ?? [], [cmp.data]);
  const h2h = useMemo(() => headToHead(shown), [shown]);
  const skillRows = useMemo(() => skillsMatrix(shown), [shown]);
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

          <section aria-label="Head to head" className="flex flex-col gap-3">
            <div><h2 className="text-md font-semibold">Head to head</h2>
              <p className="mt-0.5 max-w-[80ch] text-sm text-ink-2">The key facts side by side. Criteria led counts only the criteria every compared candidate was scored on.</p></div>
            <div className="rounded-panel border border-line bg-surface p-5">
              {ids.length >= 2 && cmp.isPending ? <SkeletonTable rows={6} />
                : cmp.isError ? <ErrorState message="This comparison couldn't be loaded." onRetry={() => cmp.refetch()} />
                : shown.length >= 2 ? <HeadToHead rows={h2h} names={shown.map((a) => names[a.application_id])} />
                : <p className="text-base text-ink-2">Choose two to four candidates to compare.</p>}
            </div>
          </section>

          <ChartFrame title="Against the company and the market" loading={ids.length >= 2 && cmp.isPending}
            summary="Each compared candidate's score with the average of this job's applicants (J), the average across your company's jobs (C) and the market median for the role (M)."
            table={cmp.data ? <DataTable caption="Against the company and the market"
              head={["Candidate", "Score", "vs this job's applicants", "vs your company", "vs the market", "Company percentile", "Salary vs market"]}
              rows={cmp.data.items.slice(0, 4).map((a) => {
                const b = a.benchmark; const sc = a.suitability_score;
                const d = (v: number | null | undefined) => (sc == null || v == null ? "—" : signed(sc - v));
                return [names[a.application_id], fmt(sc), d(b?.local?.batch_avg), d(b?.organizational?.org_avg), d(b?.market?.median_suitability),
                  b?.organizational?.percentile != null ? ordinal(Math.round(b.organizational.percentile)) : "—",
                  b?.market?.salary_delta_pct != null ? `${signed(b.market.salary_delta_pct, 0)}%` : "—"];
              })} /> : <p className="text-base text-ink-2">Choose two to four candidates to compare.</p>}>
            {cmp.data ? <LevelsChart rows={cmp.data.items.slice(0, 4).map((a, i) => ({ id: a.application_id, name: names[a.application_id],
              seriesIndex: (i + 1) as 1 | 2 | 3 | 4, score: a.suitability_score, levels: levelsOf(a.benchmark) }))} />
              : <p className="text-base text-ink-2">Choose two to four candidates above to see them against the company and the market.</p>}
          </ChartFrame>

          <ChartFrame title="Levels in detail" loading={ids.length >= 2 && cmp.isPending}
            summary="How far each candidate is above or below this job's applicants, your company and the market, then every figure behind it."
            table={shown.length >= 2 ? <DataTable caption="Difference from each level" head={["Candidate", "vs this job's average", "vs company average", "vs market median"]}
              rows={shown.map((a) => { const sc = a.suitability_score; const dd = (v: number | null | undefined) => (sc == null || v == null ? "—" : signed(sc - v));
                return [names[a.application_id], dd(a.benchmark?.local?.batch_avg), dd(a.benchmark?.organizational?.org_avg), dd(a.benchmark?.market?.median_suitability)]; })} />
              : <p className="text-base text-ink-2">Choose two to four candidates to compare.</p>}>
            {shown.length >= 2 ? <LevelsDetail items={shown} names={shown.map((a) => names[a.application_id])} />
              : <p className="text-base text-ink-2">Choose two to four candidates above to see every level in detail.</p>}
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

          <ChartFrame title="Skills side by side" loading={ids.length >= 2 && cmp.isPending}
            summary="Each compared candidate's skills, stronger colour for higher proficiency, with the market average for the role. Skills more of them share come first."
            table={skillRows.length ? <DataTable caption="Skills" head={["Skill", ...shown.map((a) => names[a.application_id]), "Market"]}
              rows={skillRows.map((r) => [r.name, ...r.values.map((v) => (v == null ? "—" : fmt(v, 0))), r.market == null ? "—" : fmt(r.market, 0)])} />
              : <p className="text-base text-ink-2">Choose two to four candidates to compare.</p>}>
            {skillRows.length && shown.length >= 2 ? <SkillsMatrix rows={skillRows} names={shown.map((a) => names[a.application_id])} />
              : <p className="text-base text-ink-2">Choose two to four candidates above to compare their skills.</p>}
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

        </div>
      )}
    </>
  );
}
