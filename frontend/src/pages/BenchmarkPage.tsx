import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, download, errMsg } from "../api/client";
import type { Application } from "../api/types";
import { PageHeader } from "../components/Shell";
import { Avatar, Empty, ErrorBox, Icon, Loading, ScoreBar, SectionTitle, Segmented } from "../components/ui";
import { useBatch } from "../lib/batch";
import { bhd, carTone, cls, fmt, scoreTone } from "../lib/format";

const COLORS = ["#4edea3", "#c3c0ff", "#ffb95f", "#38bdf8"];
const TT: React.CSSProperties = { background: "#374151", border: "none", borderRadius: 8, color: "#dae2fd", fontSize: 12 };
const AX = { fill: "#918fa1", fontSize: 10, fontFamily: "JetBrains Mono" };

export default function BenchmarkPage() {
  const { job } = useBatch();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const ids = (sp.get("ids") || "").split(",").map(Number).filter(Boolean);
  const [pool, setPool] = useState<Application[]>([]);
  const [scope, setScope] = useState<"batch" | "org">("batch");
  const [q, setQ] = useState("");
  const [cmp, setCmp] = useState<{ items: (Application & { benchmark: any })[]; insights: any } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const p = new URLSearchParams({ per_page: "200", sort: "rank" });
    if (scope === "batch" && job) p.set("job_id", String(job.job_id));
    if (q) p.set("q", q);
    api.get(`/applications?${p}`).then((r) => setPool(r.data.items.filter((a: Application) => a.suitability_score != null)));
  }, [job, scope, q]);

  useEffect(() => {
    if (ids.length < 2) { setCmp(null); return; }
    setError("");
    api.get(`/compare?ids=${ids.join(",")}`).then((r) => setCmp(r.data)).catch((e) => setError(errMsg(e)));
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  const setIds = (next: number[]) => setSp(next.length ? { ids: next.join(",") } : {});
  const toggle = (id: number) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 4 ? ids : [...ids, id]);

  const items = cmp?.items || [];
  const radar = useMemo(() => {
    const names = Array.from(new Set(items.flatMap((a) => a.evaluation?.criteria.map((c) => c.name) || [])));
    return names.map((n) => {
      const row: Record<string, any> = { criterion: n.length > 22 ? n.slice(0, 20) + "…" : n };
      items.forEach((a, i) => { row[`c${i}`] = a.evaluation?.criteria.find((c) => c.name === n)?.score ?? 0; });
      const avg = items[0]?.benchmark.local.criteria.find((c: any) => c.name === n)?.batch_avg;
      row.batch = avg ?? 0;
      return row;
    });
  }, [items]);
  const levels = useMemo(() => items.map((a) => ({
    name: a.candidate!.name.split(" ")[0], candidate: a.suitability_score, batch: a.benchmark.local.batch_avg,
    org: a.benchmark.organizational.org_avg, market: a.benchmark.market.median_suitability,
  })), [items]);
  const sameJob = cmp?.insights?.same_job;

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">FR-06 Local · FR-07 Organisational · FR-08 Market — UC-04 Compare Candidates</span>}
        title="Multi-Level Candidate Benchmark Comparison"
        chips={<span className="pill bg-primary-container/20 text-primary">{ids.length}/4 selected</span>}
        actions={<>
          <button className="btn-secondary" disabled={ids.length < 2} onClick={() => download(`/compare/export.csv?ids=${ids.join(",")}`, "comparison.csv")}><Icon n="file_download" />Export CSV</button>
          <button className="btn-outline" disabled={!ids.length} onClick={() => setIds([])}><Icon n="restart_alt" />Clear</button>
        </>} />

      <div className="card flex flex-col gap-space-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-sm">
          <SectionTitle icon="group_add" title="Select 2–4 evaluated candidates" sub={scope === "batch" ? `From ${job?.title}` : "From the whole organisation (cross-batch)"} />
          <div className="flex items-center gap-space-sm">
            <Segmented value={scope} onChange={setScope} options={[{ v: "batch", label: "Active batch" }, { v: "org", label: "Organisation" }]} />
            <div className="flex items-center h-9 px-space-sm rounded-lg bg-surface-container-high gap-1.5 w-56"><Icon n="search" className="text-outline text-base" />
              <input className="bg-transparent outline-none text-body-sm w-full" placeholder="Name or skill…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
        </div>
        <div className="flex gap-space-xs overflow-x-auto pb-1">
          {pool.map((a) => {
            const on = ids.includes(a.application_id); const idx = ids.indexOf(a.application_id);
            return (
              <button key={a.application_id} onClick={() => toggle(a.application_id)}
                className={cls("flex items-center gap-space-sm p-space-sm rounded-lg border min-w-[220px] text-left transition-colors",
                  on ? "border-transparent bg-surface-container-highest" : "border-white/5 bg-surface-container hover:bg-surface-container-high")}
                style={on ? { boxShadow: `inset 0 0 0 1px ${COLORS[idx]}` } : undefined}>
                <Avatar text={a.candidate!.initials} size="w-8 h-8" tone={on ? "bg-primary-container text-white" : "bg-surface-variant text-on-surface"} />
                <div className="min-w-0 flex-1"><div className="text-body-sm font-semibold truncate">{a.candidate!.name}</div>
                  <div className="font-mono text-label-sm text-outline truncate">{scope === "org" ? a.job_code : `#${a.rank}`} · {fmt(a.cost_to_ability_ratio, 1)} BHD/pt</div></div>
                <span className={cls("font-mono text-label-md font-bold", scoreTone(a.suitability_score).text)}>{fmt(a.suitability_score)}</span>
                {on && <Icon n="check_circle" fill className="text-base" />}
              </button>
            );
          })}
        </div>
      </div>

      {error && <ErrorBox msg={error} />}
      {ids.length < 2 ? <div className="card"><Empty icon="compare_arrows" title="Pick at least two candidates" hint="Tip: select rows on the Candidate Leaderboard and press “Compare selected”." /></div>
        : !cmp ? <Loading label="Computing local, organisational and market benchmarks…" /> : <>
          {!sameJob && <div className="flex items-center gap-space-sm p-space-sm rounded-lg bg-tertiary-container/20 text-tertiary font-mono text-label-sm"><Icon n="info" className="text-sm" />
            Candidates come from different job batches — criterion scores are rubric-specific; compare overall scores and market metrics.</div>}

          <div className={cls("grid gap-space-md", items.length === 2 ? "md:grid-cols-2" : items.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2 xl:grid-cols-4")}>
            {items.map((a, i) => {
              const b = a.benchmark; const c = a.candidate!; const t = scoreTone(a.suitability_score); const ct = carTone(a.cost_to_ability_ratio, b.market.market_car || 20);
              const best = cmp.insights.best_score?.application_id === a.application_id; const value = cmp.insights.best_value?.application_id === a.application_id;
              return (
                <div key={a.application_id} className="bg-[#111827] rounded-2xl p-space-lg border border-white/[0.08] flex flex-col gap-space-md"
                  style={best ? { boxShadow: "0 0 16px -2px rgba(16,185,129,0.25)" } : undefined}>
                  <div className="flex items-start gap-space-sm">
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center text-headline-sm font-bold text-[#0b1326]" style={{ background: COLORS[i] }}>{c.initials}</div>
                    <div className="min-w-0 flex-1">
                      <div className="text-headline-sm truncate">{c.name}</div>
                      <div className="font-mono text-label-sm text-on-surface-variant truncate">{c.current_title}</div>
                      <div className="flex gap-1 mt-1 flex-wrap">{best && <span className="chip-emerald">Top score</span>}{value && <span className="chip-amber">Best value</span>}<span className="chip-neutral">{a.job_code}</span></div>
                    </div>
                    <button className="btn-icon" onClick={() => toggle(a.application_id)}><Icon n="close" className="text-sm" /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-space-sm">
                    <div className="bg-surface-container-lowest rounded-lg p-space-sm"><span className="label">Suitability</span><div className={cls("font-mono text-headline-lg font-bold", t.text)}>{fmt(a.suitability_score)}</div><ScoreBar value={a.suitability_score} /></div>
                    <div className="bg-surface-container-lowest rounded-lg p-space-sm"><span className="label">Cost/ability</span><div className={cls("font-mono text-headline-lg font-bold", ct.text)}>{fmt(a.cost_to_ability_ratio, 2)}</div><span className={ct.chip}>{ct.label}</span></div>
                  </div>
                  <div className="flex flex-col gap-1.5 font-mono text-label-sm text-on-surface-variant">
                    <span className="label text-primary">Local · batch</span>
                    <R l="Rank" r={`#${b.local.rank} of ${b.local.batch_size}`} /><R l="Percentile" r={`P${fmt(b.local.percentile, 0)}`} /><R l="vs batch avg" r={`${dl(a.suitability_score! - b.local.batch_avg)}`} />
                    <span className="label text-primary mt-1">Organisational</span>
                    <R l="Org percentile" r={`P${fmt(b.organizational.percentile, 0)} / ${b.organizational.population}`} />
                    <R l="vs historical avg" r={b.organizational.historical_avg ? dl(a.suitability_score! - b.organizational.historical_avg) : "—"} />
                    <R l="Other applications" r={String(b.organizational.other_applications.length)} />
                    <span className="label text-primary mt-1">Market</span>
                    <R l="Expected salary" r={`${bhd(a.salary_used)}${a.salary_source === "market" ? "*" : ""}`} />
                    <R l="Market P25 / P50 / P75" r={`${fmt(b.market.salary_p25, 0)} / ${fmt(b.market.salary_p50, 0)} / ${fmt(b.market.salary_p75, 0)}`} />
                    <R l="Salary vs P50" r={b.market.salary_delta_pct != null ? `${b.market.salary_delta_pct > 0 ? "+" : ""}${fmt(b.market.salary_delta_pct)}%` : "—"} tone={(b.market.salary_delta_pct || 0) <= 0 ? "text-secondary" : "text-tertiary"} />
                    <R l="vs market median score" r={dl(b.market.score_delta)} />
                  </div>
                  <div className="flex gap-space-xs mt-auto">
                    {a.report_id && <button className="btn-secondary h-8 flex-1 text-body-sm" onClick={() => nav(`/reports/${a.report_id}`)}><Icon n="description" className="text-sm" />Report</button>}
                    <button className="btn-secondary h-8 flex-1 text-body-sm" onClick={() => nav(`/candidates/${a.candidate_id}`)}><Icon n="person" className="text-sm" />Profile</button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
            <div className="lg:col-span-6 card flex flex-col gap-space-sm">
              <SectionTitle icon="radar" title="Competency Radar" sub={sameJob ? "Per-criterion LLM scores vs. batch average (dashed)." : "Shown for the first candidate's rubric."} />
              <div className="h-80"><ResponsiveContainer>
                <RadarChart data={radar} outerRadius="72%">
                  <PolarGrid stroke="#464555" /><PolarAngleAxis dataKey="criterion" tick={AX} /><PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar name="Batch avg" dataKey="batch" stroke="#918fa1" strokeDasharray="4 3" fill="transparent" />
                  {items.map((a, i) => <Radar key={a.application_id} name={a.candidate!.name} dataKey={`c${i}`} stroke={COLORS[i]} fill={COLORS[i]} fillOpacity={0.12} />)}
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono" }} /><Tooltip contentStyle={TT} />
                </RadarChart></ResponsiveContainer></div>
            </div>
            <div className="lg:col-span-6 card flex flex-col gap-space-sm">
              <SectionTitle icon="stacked_line_chart" tone="text-secondary" title="Three-Level Calibration" sub="Candidate vs. batch, organisation and market medians." />
              <div className="h-80"><ResponsiveContainer>
                <BarChart data={levels} margin={{ left: -20 }}>
                  <CartesianGrid stroke="#464555" strokeOpacity={0.3} vertical={false} /><XAxis dataKey="name" tick={AX} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={AX} axisLine={false} tickLine={false} /><Tooltip contentStyle={TT} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono" }} />
                  <Bar dataKey="candidate" name="Candidate" fill="#4edea3" radius={[4, 4, 0, 0]} /><Bar dataKey="batch" name="Batch avg" fill="#918fa1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="org" name="Org avg" fill="#4f46e5" radius={[4, 4, 0, 0]} /><Bar dataKey="market" name="Market median" fill="#ffb95f" radius={[4, 4, 0, 0]} />
                </BarChart></ResponsiveContainer></div>
            </div>
          </div>

          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="table_chart" title="Criterion-by-Criterion Matrix" sub="Best score per row highlighted." />
            <div className="overflow-x-auto"><table className="w-full text-body-sm">
              <thead><tr className="bg-surface-container-lowest"><th className="th rounded-l-lg">Criterion</th><th className="th">Weight</th>
                {items.map((a, i) => <th key={a.application_id} className="th" style={{ color: COLORS[i] }}>{a.candidate!.name}</th>)}<th className="th rounded-r-lg">Batch avg</th></tr></thead>
              <tbody>
                {(items[0]?.evaluation?.criteria || []).map((c) => {
                  const vals = items.map((a) => a.evaluation?.criteria.find((x) => x.name === c.name)?.score);
                  const max = Math.max(...(vals.filter((v) => v != null) as number[]));
                  return <tr key={c.name} className="hover:bg-surface-container/50">
                    <td className="td text-on-surface">{c.name}</td><td className="td font-mono text-label-md text-outline">{c.weight}%</td>
                    {vals.map((v, i) => <td key={i} className={cls("td font-mono text-label-md", v === max ? "text-secondary font-bold" : "text-on-surface-variant")}>{v != null ? fmt(v) : "—"}</td>)}
                    <td className="td font-mono text-label-md text-outline">{fmt(items[0].benchmark.local.criteria.find((x: any) => x.name === c.name)?.batch_avg)}</td></tr>;
                })}
                <tr className="bg-surface-container-high/40"><td className="td font-semibold">Weighted suitability</td><td className="td" />
                  {items.map((a) => <td key={a.application_id} className={cls("td font-mono text-label-lg font-bold", scoreTone(a.suitability_score).text)}>{fmt(a.suitability_score)}</td>)}
                  <td className="td font-mono text-label-md text-outline">{fmt(items[0]?.benchmark.local.batch_avg)}</td></tr>
              </tbody></table></div>
          </div>

          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="finance" tone="text-tertiary" title="Market Skill Benchmark" sub={`Candidate proficiency vs. market average · source: ${items[0]?.benchmark.market.source}`} />
            <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-space-md">
              {items.map((a, i) => (
                <div key={a.application_id} className="flex flex-col gap-1">
                  <span className="font-mono text-label-md" style={{ color: COLORS[i] }}>{a.candidate!.name}</span>
                  {a.benchmark.market.skills.slice(0, 7).map((s: any) => (
                    <div key={s.skill} className="flex items-center gap-2 font-mono text-label-sm">
                      <span className="w-28 truncate text-on-surface-variant">{s.skill}</span>
                      <div className="flex-1 relative h-2 rounded-full bg-surface-container-lowest">
                        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${s.candidate}%`, background: COLORS[i], opacity: 0.8 }} />
                        {s.market != null && <div className="absolute -top-0.5 w-0.5 h-3 bg-tertiary" style={{ left: `${s.market}%` }} />}
                      </div>
                      <span className={cls("w-10 text-right", (s.delta || 0) >= 0 ? "text-secondary" : "text-error")}>{s.delta != null ? dl(s.delta) : ""}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <span className="font-mono text-label-sm text-outline">Amber tick = market average proficiency. * salary estimated from market P50 when not stated in the resume.</span>
          </div>
        </>}
    </div>
  );
}

const dl = (v: number) => `${v >= 0 ? "+" : ""}${fmt(v)}`;
const R = ({ l, r, tone = "text-on-surface" }: { l: string; r: string; tone?: string }) =>
  <div className="flex justify-between"><span>{l}</span><span className={cls("font-semibold", tone)}>{r}</span></div>;
