import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart,
  Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { api, download, errMsg } from "../api/client";
import type { Application } from "../api/types";
import { PageHeader } from "../components/Shell";
import { Avatar, Empty, ErrorBox, Icon, Kpi, Loading, SectionTitle, Segmented, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { bhd, carTone, cls, date, fmt, scoreTone } from "../lib/format";

interface Dash {
  kpis: Record<string, any>; distribution: { range: string; count: number }[];
  funnel: { stage: string; hint: string; count: number; pct: number }[];
  skills_heatmap: { skill: string; weight: number; batch_avg: number; market_avg: number; delta: number; prevalence: number;
    market_prevalence: number; assessment: { label: string; level: string } }[];
  advisory: { skill: string; text: string } | null;
  scatter: { application_id: number; candidate_id: number; name: string; score: number; salary: number; car: number; salary_source: string }[];
  top_candidates: Application[]; by_job: { job_id: number; code: string; title: string; applicants: number; avg_score: number; top_score: number; recommended: number }[];
  applicants_per_week: { week: string; start: string; count: number }[];
  upcoming_interviews: { interview_id: number; scheduled_at: string; status: string; candidate_name: string; job_title: string; candidate_id: number }[];
}

const LEVEL = {
  surplus: { dot: "bg-secondary", text: "text-secondary", chip: "chip-emerald" },
  par: { dot: "bg-tertiary", text: "text-tertiary", chip: "chip-amber" },
  gap: { dot: "bg-tertiary", text: "text-tertiary", chip: "chip-amber" },
  critical: { dot: "bg-error", text: "text-error", chip: "chip-crimson" },
} as Record<string, { dot: string; text: string; chip: string }>;

const BAR_FILL = ["#2d3449", "#2d3449", "rgba(195,192,255,0.45)", "#4f46e5", "#00a572"];

export default function AnalyticsPage() {
  const { job } = useBatch();
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [scope, setScope] = useState<"job" | "all">("job");
  const [d, setD] = useState<Dash | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const qs = scope === "job" && job ? `?job_id=${job.job_id}` : "";
    api.get(`/analytics${qs}`).then((r) => { setD(r.data); setError(""); }).catch((e) => setError(errMsg(e)));
  }, [job, scope]);
  useEffect(load, [load]);

  async function rescore() {
    if (!job) return;
    setBusy(true);
    try {
      const r = await api.post(`/jobs/${job.job_id}/rescore`);
      toast(`Re-scoring queued for ${r.data.queued} resumes (${r.data.skipped_finalized} finalized skipped).`, "info");
      setTimeout(load, 2500);
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); }
  }

  if (error) return <div className="px-gutter py-space-lg"><ErrorBox msg={error} /></div>;
  if (!d) return <Loading label="Aggregating recruitment analytics…" />;
  const k = d.kpis;

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader
        eyebrow={<>
          {job && scope === "job" && <span className="uppercase tracking-wider text-primary bg-primary-container/20 px-space-xs py-0.5 rounded">Requisition {job.code}</span>}
          {job?.rubric_locked && scope === "job" && <span className="flex items-center gap-1"><Icon n="verified" className="text-xs text-secondary" />Rubric locked</span>}
          {job && scope === "job" && <span>Created {date(job.created_at)}</span>}
          <Segmented value={scope} onChange={setScope} options={[{ v: "job", label: "Active batch" }, { v: "all", label: "Organisation" }]} />
        </>}
        title="Recruitment Analytics & Intelligence Summary"
        actions={<>
          {can("admin", "manager") && scope === "job" && (
            <button className="btn-secondary" onClick={rescore} disabled={busy}>
              {busy ? <Spinner /> : <Icon n="sync" className="text-primary" />} Trigger LLM Re-Scoring
            </button>
          )}
          <button className="btn-secondary" onClick={() => download(`/analytics/export.csv${scope === "job" && job ? `?job_id=${job.job_id}` : ""}`, "LIRES_dashboard.csv")}>
            <Icon n="download" /> Export Dashboard CSV
          </button>
          <button className="btn-primary" onClick={() => nav("/leaderboard?min_score=85")}>
            <Icon n="star" /> View {k.high_match} Finalists
          </button>
        </>}
      />

      {k.resumes_total === 0 ? (
        <div className="card"><Empty icon="query_stats" title="No applications in this batch yet"
          hint="Upload resumes to start generating suitability distributions, funnels and market gap analysis."
          action={<button className="btn-primary mt-2" onClick={() => nav("/upload")}><Icon n="upload_file" />Upload resumes</button>} /></div>
      ) : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-space-md">
          <Kpi label="Resumes Processed" icon="folder_shared" value={k.resumes_processed} unit={`/ ${k.resumes_total}`}
            bar={(100 * k.resumes_processed) / (k.resumes_total || 1)} foot={`${k.failed} failed`} footRight={`${fmt(k.parsed_pct)}% parsed`} />
          <Kpi label="Mean Suitability" icon="tune" tone="text-secondary" value={fmt(k.mean_suitability)} unit="/ 100"
            bar={k.mean_suitability} barTone="bg-secondary" foot={`Median ${fmt(k.median_suitability)}`} footRight={`σ = ${fmt(k.std_suitability)}`} />
          <Kpi label="Cost-to-Ability Ratio" icon="currency_exchange" tone="text-tertiary"
            value={<span className="text-tertiary">{fmt(k.avg_car, 2)}</span>} unit="BHD / pt"
            foot="Formula: Salary ÷ Score" footRight={<span className="text-secondary">best {fmt(k.best_car, 2)}</span>} />
          <Kpi label="High-Match Finalists" icon="verified_user" value={<span className="text-secondary">{k.high_match}</span>} unit="candidates"
            foot="Score ≥ 85.0" footRight={`${k.recommended} ≥ threshold ${k.threshold}`} />
          <Kpi label="LLM Pipeline SLA" icon="bolt" tone="text-secondary" value={<>{fmt(k.avg_latency_s, 2)}<span className="text-label-lg text-outline">s</span></>}
            unit="avg latency" foot={k.avg_latency_s !== null && k.avg_latency_s <= 10 ? <span className="text-secondary">NFR-01 met (≤ 10 s)</span> : "NFR-01 target ≤ 10 s"}
            footRight={`${k.failed} unparsed`} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-8 card flex flex-col gap-space-md">
            <SectionTitle icon="show_chart" title="Applicants per week" sub={`Last 8 weeks · ${k.platform_applicants ?? 0} applied through LIRES, the rest uploaded by your team`} />
            <div className="h-48">
              <ResponsiveContainer>
                <BarChart data={d.applicants_per_week} margin={{ left: -24, right: 8 }}>
                  <CartesianGrid stroke="#1E293B" vertical={false} />
                  <XAxis dataKey="start" tickFormatter={(v) => date(v).slice(0, 6)} stroke="#64748B" fontSize={11} tickLine={false} />
                  <YAxis allowDecimals={false} stroke="#64748B" fontSize={11} tickLine={false} />
                  <Tooltip contentStyle={{ background: "#1F2937", border: "none", borderRadius: 8 }} labelFormatter={(v) => `Week of ${date(String(v))}`} />
                  <Bar dataKey="count" name="Applicants" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="lg:col-span-4 card flex flex-col gap-space-sm">
            <SectionTitle icon="event" tone="text-tertiary" title="Upcoming interviews" right={<button className="btn-ghost" onClick={() => nav("/interviews")}>All</button>} />
            {d.upcoming_interviews.length === 0 ? <p className="text-body-sm text-on-surface-variant">None scheduled.</p> : d.upcoming_interviews.map((iv) => (
              <button key={iv.interview_id} onClick={() => nav(`/candidates/${iv.candidate_id}`)} className="card-tight text-left hover:bg-surface-container-high">
                <span className="block text-body-sm font-semibold">{iv.candidate_name}</span>
                <span className="block font-mono text-label-sm text-on-surface-variant">{iv.job_title} · {new Date(iv.scheduled_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {iv.status.replace("_", " ")}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-7 card flex flex-col gap-space-md">
            <SectionTitle icon="bar_chart" title="Quantitative Suitability Distribution"
              sub={`Spread of ${k.resumes_processed} scored resumes against the weighted rubric.`}
              right={<span className="flex items-center gap-space-xs font-mono text-label-sm text-on-surface-variant"><span className="w-2.5 h-2.5 rounded-full bg-secondary" />Finalist tier ≥ 90</span>} />
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={d.distribution} margin={{ top: 16, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#464555" strokeOpacity={0.3} vertical={false} />
                  <XAxis dataKey="range" tick={{ fill: "#918fa1", fontSize: 11, fontFamily: "JetBrains Mono" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: "#918fa1", fontSize: 11, fontFamily: "JetBrains Mono" }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={TT} labelStyle={{ color: "#dae2fd" }} formatter={(v) => [`${v} candidates`, "Count"]} />
                  <Bar dataKey="count" radius={[8, 8, 0, 0]} label={{ position: "top", fill: "#c7c4d8", fontSize: 11, fontFamily: "JetBrains Mono" }}>
                    {d.distribution.map((_, i) => <Cell key={i} fill={BAR_FILL[i]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-between bg-surface-container p-space-sm rounded-lg font-mono text-label-sm text-on-surface-variant">
              <span className="flex items-center gap-space-sm"><Icon n="analytics" className="text-sm text-primary" />
                Median <strong className="text-on-surface text-label-md">{fmt(k.median_suitability)}</strong> • Std dev <strong className="text-on-surface text-label-md">±{fmt(k.std_suitability)}</strong></span>
              <span className="text-secondary">{k.recommended} at or above threshold</span>
            </div>
          </div>

          <div className="lg:col-span-5 card flex flex-col gap-space-md">
            <SectionTitle icon="filter_alt" tone="text-secondary" title="Recruitment Pipeline Funnel" sub="Progression from ingestion to interview stage."
              right={<span className="chip-neutral">FR-10 live</span>} />
            <div className="flex flex-col gap-space-xs">
              {d.funnel.map((f, i) => {
                const last = i === d.funnel.length - 1;
                return (
                  <div key={f.stage} className={cls("flex items-center justify-between p-space-sm rounded-lg transition-colors",
                    last ? "bg-secondary-container/20" : "bg-surface-container hover:bg-surface-container-high")}>
                    <div className="flex items-center gap-space-sm">
                      <span className={cls("w-6 h-6 rounded-full flex items-center justify-center font-mono text-label-sm font-bold",
                        last ? "bg-secondary text-on-secondary" : i === 1 ? "bg-primary/20 text-primary" : "bg-surface-container-highest text-on-surface-variant")}>{i + 1}</span>
                      <div className="flex flex-col">
                        <span className={cls("font-mono text-label-md", last ? "text-secondary font-bold" : "text-on-surface")}>{f.stage}</span>
                        <span className="font-mono text-label-sm text-on-surface-variant">{f.hint}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-space-md">
                      <span className={cls("font-mono text-label-lg font-bold", last ? "text-secondary" : "text-on-surface")}>{f.count}</span>
                      <span className="font-mono text-label-sm text-outline w-12 text-right">{fmt(f.pct)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="font-mono text-label-sm text-on-surface-variant">
              Overall conversion: <strong className="text-secondary text-label-md">{fmt(d.funnel[d.funnel.length - 1]?.pct)}%</strong>
            </div>
          </div>
        </div>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="grid_on" tone="text-tertiary" title="Core Skills Heatmap & Market Gap Analysis"
            sub="Applicant proficiency on rubric skills vs. the market benchmark feed (FR-08)."
            right={<div className="flex items-center gap-space-sm flex-wrap font-mono text-label-sm">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-secondary" />Surplus</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-tertiary" />Par / gap</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-error" />Severe gap</span></div>} />
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead><tr className="bg-surface-container-lowest">
                {["Competency", "Rubric weight", "Batch avg", "Market avg", "Delta", "Applicant prevalence", "Assessment"].map((h, i) =>
                  <th key={h} className={cls("th", i === 0 && "rounded-l-lg", i === 6 && "rounded-r-lg")}>{h}</th>)}
              </tr></thead>
              <tbody>
                {d.skills_heatmap.map((s) => {
                  const L = LEVEL[s.assessment.level] || LEVEL.par;
                  return (
                    <tr key={s.skill} className={cls("hover:bg-surface-container/50", s.assessment.level === "critical" && "bg-error-container/5")}>
                      <td className="td text-headline-sm"><span className="flex items-center gap-space-xs"><span className={cls("w-2 h-2 rounded-full", L.dot)} />
                        <span className={s.assessment.level === "critical" ? "text-error" : "text-on-surface"}>{s.skill}</span></span></td>
                      <td className="td font-mono text-label-md text-on-surface-variant">{fmt(s.weight)}%</td>
                      <td className={cls("td font-mono text-label-md font-bold", L.text)}>{fmt(s.batch_avg)} / 100</td>
                      <td className="td font-mono text-label-md text-on-surface-variant">{fmt(s.market_avg)} / 100</td>
                      <td className={cls("td font-mono text-label-md font-semibold", s.delta >= 0 ? "text-secondary" : L.text)}>{s.delta >= 0 ? "+" : ""}{fmt(s.delta)} pts</td>
                      <td className="td"><div className="flex items-center gap-space-xs">
                        <div className="w-20 bar-track"><div className={cls("h-1.5 rounded-full", L.dot)} style={{ width: `${s.prevalence}%` }} /></div>
                        <span className="font-mono text-label-sm">{fmt(s.prevalence, 0)}%</span>
                        <span className="font-mono text-label-sm text-outline">mkt {fmt(s.market_prevalence, 0)}%</span></div></td>
                      <td className="td"><span className={L.chip}>{s.assessment.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {d.advisory && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-md p-space-md rounded-lg bg-surface-container">
              <div className="flex items-start gap-space-sm">
                <Icon n="warning" className="text-tertiary text-2xl mt-0.5" />
                <div><div className="text-headline-sm">Algorithmic Talent Advisory</div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">{d.advisory.text}</p></div>
              </div>
              <button className="btn-secondary h-8 text-label-md font-mono" onClick={() => nav(`/leaderboard?q=${encodeURIComponent(d.advisory!.skill)}`)}>
                Candidates with {d.advisory.skill} <Icon n="arrow_forward" className="text-xs" />
              </button>
            </div>
          )}
        </div>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="scatter_plot" tone="text-secondary" title="Cost-to-Ability Efficiency Frontier (BHD vs. Suitability)"
            sub="Expected Salary (BHD) ÷ Suitability Score (0–100). Lower ratio = better value. Hover a point for details."
            right={<span className="font-mono text-label-sm text-on-surface-variant flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-secondary/80" />High-value zone: score ≥ 85 & ratio ≤ 16</span>} />
          <div className="h-80 bg-surface-container rounded-xl p-space-sm">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 16, right: 24, bottom: 12, left: 8 }}>
                <CartesianGrid stroke="#464555" strokeOpacity={0.3} />
                <XAxis type="number" dataKey="score" name="Suitability" domain={[30, 100]} tick={AX} axisLine={false}
                  label={{ value: "Suitability score", position: "insideBottomRight", offset: -4, fill: "#918fa1", fontSize: 10 }} />
                <YAxis type="number" dataKey="salary" name="Salary" tick={AX} axisLine={false} width={64}
                  tickFormatter={(v) => `${v}`} label={{ value: "BHD / month", angle: -90, position: "insideLeft", fill: "#918fa1", fontSize: 10 }} />
                <ZAxis range={[60, 60]} />
                <ReferenceArea x1={85} x2={100} y1={0} y2={1600} fill="#4edea3" fillOpacity={0.06} stroke="#4edea3" strokeOpacity={0.25} strokeDasharray="4 3" />
                <ReferenceLine x={job?.threshold ?? 75} stroke="#c3c0ff" strokeDasharray="4 3" strokeOpacity={0.5} />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ payload }) => {
                  const p = payload?.[0]?.payload; if (!p) return null;
                  return <div style={TT} className="p-space-sm rounded-lg">
                    <div className="text-headline-sm">{p.name}</div>
                    <div className="font-mono text-label-sm text-secondary">Score {fmt(p.score)} · {bhd(p.salary)}{p.salary_source === "market" ? " (market est.)" : ""}</div>
                    <div className="font-mono text-label-sm text-on-surface-variant">Ratio {fmt(p.car, 2)} BHD/pt</div></div>;
                }} />
                <Scatter data={d.scatter} onClick={(p: any) => nav(`/candidates/${p.candidate_id}`)}>
                  {d.scatter.map((p) => <Cell key={p.application_id} cursor="pointer"
                    fill={p.score >= 85 && p.car <= 16 ? "#4edea3" : p.car > 22 ? "#918fa1" : p.score >= 75 ? "#c3c0ff" : "#ffb95f"} />)}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-8 card flex flex-col gap-space-md">
            <SectionTitle icon="leaderboard" title="Top Candidate Leaderboard Preview" sub="Top 5 by weighted suitability, ties broken by cost-to-ability."
              right={<button className="btn-ghost" onClick={() => nav("/leaderboard")}>View full leaderboard <Icon n="arrow_forward" className="text-sm" /></button>} />
            <div className="flex flex-col gap-space-xs">
              {d.top_candidates.map((a, i) => {
                const c = a.candidate!;
                return (
                  <div key={a.application_id} className="flex flex-col md:flex-row md:items-center justify-between gap-space-md p-space-md rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors">
                    <div className="flex items-center gap-space-md min-w-0">
                      <div className={cls("w-10 h-10 rounded-full flex items-center justify-center font-mono text-label-lg font-bold flex-shrink-0",
                        i < 3 ? "bg-secondary/20 text-secondary" : "bg-surface-container-highest text-on-surface-variant")}>#{a.rank ?? i + 1}</div>
                      <Avatar text={c.initials} tone={i === 0 ? "bg-primary-container text-on-primary-container" : "bg-surface-variant text-on-surface"} />
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-space-xs flex-wrap">
                          <span className="text-headline-sm font-semibold truncate">{c.name}</span>
                          <span className={scoreTone(a.suitability_score).chip}>{a.evaluation?.recommendation?.verdict || scoreTone(a.suitability_score).label}</span>
                          {scope === "all" && <span className="chip-neutral">{a.job_code}</span>}
                        </div>
                        <span className="text-body-sm text-on-surface-variant truncate">{c.current_title} • {fmt(c.years_experience)} yrs • {c.location}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between md:justify-end gap-space-lg">
                      <div className="flex flex-col text-right font-mono">
                        <span className="text-label-sm text-outline">Suitability <span className={cls("text-label-lg font-bold", scoreTone(a.suitability_score).text)}>{fmt(a.suitability_score)} / 100</span></span>
                        <span className="text-label-sm text-on-surface-variant">{bhd(a.salary_used)} • <span className={carTone(a.cost_to_ability_ratio).text}>{fmt(a.cost_to_ability_ratio, 2)} BHD/pt</span></span>
                      </div>
                      <div className="flex items-center gap-space-xs">
                        {a.report_id && <button className="btn-icon" title="Evaluation report" onClick={() => nav(`/reports/${a.report_id}`)}><Icon n="description" className="text-base" /></button>}
                        <button className="btn-icon" title="Compare" onClick={() => nav(`/benchmark?ids=${a.application_id}`)}><Icon n="compare_arrows" className="text-base" /></button>
                        <button className="btn-icon" title="Profile" onClick={() => nav(`/candidates/${a.candidate_id}`)}><Icon n="person" className="text-base" /></button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="lg:col-span-4 card flex flex-col gap-space-md">
            <SectionTitle icon="stacked_bar_chart" title="Job-Batch Comparison" sub="Average suitability per requisition." />
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={d.by_job} layout="vertical" margin={{ left: 0, right: 24 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis type="category" dataKey="code" width={100} tick={AX} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TT} formatter={(v) => [fmt(v as number), "Avg score"]} labelFormatter={(l) => d.by_job.find((j) => j.code === l)?.title} />
                  <Bar dataKey="avg_score" radius={[0, 6, 6, 0]} fill="#4f46e5" label={{ position: "right", fill: "#c7c4d8", fontSize: 11, fontFamily: "JetBrains Mono" }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {d.by_job.map((j) => (
              <div key={j.job_id} className="flex items-center justify-between font-mono text-label-sm text-on-surface-variant">
                <span className="truncate">{j.title}</span><span>{j.applicants} apps · {j.recommended} rec.</span>
              </div>
            ))}
          </div>
        </div>
      </>}
    </div>
  );
}

const TT: React.CSSProperties = { background: "#374151", border: "none", borderRadius: 8, boxShadow: "0 10px 25px -5px rgba(0,0,0,.6)", color: "#dae2fd", fontSize: 12 };
const AX = { fill: "#918fa1", fontSize: 11, fontFamily: "JetBrains Mono" };
