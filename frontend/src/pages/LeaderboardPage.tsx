import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, download, errMsg } from "../api/client";
import type { Application, Interview } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { PageHeader } from "../components/Shell";
import { Avatar, Empty, Icon, Loading, ScoreBar, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { bhd, carTone, cls, dateTime, fitTone, fmt, scoreTone, STATUS } from "../lib/format";
import { IV_STATUS } from "../lib/ics";

const PER = 15;
const EXP = [{ v: "", label: "All tiers" }, { v: "0-3", label: "0–3 yrs (Junior)" }, { v: "3-5", label: "3–5 yrs (Mid)" }, { v: "5-8", label: "5–8 yrs (Senior)" }, { v: "8-50", label: "8+ yrs (Staff/Lead)" }];

export default function LeaderboardPage() {
  const { job, jobs, loaded } = useBatch();
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [minScore, setMinScore] = useState(Number(sp.get("min_score") || 0));
  const [maxCar, setMaxCar] = useState(Number(sp.get("max_car") || 40));
  const [exp, setExp] = useState("");
  const [edu, setEdu] = useState("");
  const [status, setStatus] = useState(sp.get("status") || "");
  const [q, setQ] = useState(sp.get("q") || "");
  const [sort, setSort] = useState("rank");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Application[]; total: number } | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  // "Schedule interviews": one scheduling form per selected candidate, in turn
  const [queue, setQueue] = useState<number[]>([]);
  const [drawerId, setDrawerId] = useState<number | null>(null);
  const manager = can("admin", "manager");

  useEffect(() => { setQ(sp.get("q") || ""); setStatus(sp.get("status") || ""); setMinScore(Number(sp.get("min_score") || 0)); }, [sp]);

  const load = useCallback(() => {
    if (!job) return;
    const p = new URLSearchParams({ job_id: String(job.job_id), sort, page: String(page), per_page: String(PER) });
    if (minScore > 0) p.set("min_score", String(minScore));
    if (maxCar < 40) p.set("max_car", String(maxCar));
    if (exp) { const [a, b] = exp.split("-"); p.set("exp_min", a); p.set("exp_max", b); }
    if (edu) p.set("edu", edu);
    if (status) p.set("status", status);
    if (q) p.set("q", q);
    api.get(`/applications?${p}`).then((r) => {
      setData(r.data);
      if (drawerId === null && r.data.items[0]) setDrawerId(r.data.items[0].application_id);
    });
  }, [job, sort, page, minScore, maxCar, exp, edu, status, q]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  // filters or batch changed → back to page 1 (only when not already there, so it never double-fetches)
  useEffect(() => { setPage((p) => (p === 1 ? p : 1)); }, [job?.job_id, minScore, maxCar, exp, edu, status, q]);
  // switching batch must not keep the previous batch's candidate open in the drawer, or its selection
  useEffect(() => { setDrawerId(null); setSelected([]); setData(null); }, [job?.job_id]);

  const items = data?.items || [];
  const stats = useMemo(() => {
    const scored = items.filter((a) => a.suitability_score != null);
    const top = scored.reduce<Application | null>((b, a) => (!b || (a.suitability_score || 0) > (b.suitability_score || 0) ? a : b), null);
    const best = scored.filter((a) => a.cost_to_ability_ratio).reduce<Application | null>((b, a) => (!b || a.cost_to_ability_ratio! < b.cost_to_ability_ratio! ? a : b), null);
    const cars = scored.map((a) => a.cost_to_ability_ratio).filter(Boolean) as number[];
    return { top, best, avgCar: cars.length ? cars.reduce((s, x) => s + x, 0) / cars.length : null };
  }, [items]);

  const toggle = (id: number) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? (toast("Compare up to 4 candidates", "info"), s) : [...s, id]);

  async function bulk(st: string) {
    try {
      const r = await api.post("/applications/bulk-status", { ids: selected, status: st });
      toast(r.data.updated ? `${r.data.updated} candidate(s) moved to ${STATUS[st].label}` : "No changes — the selected candidates are already at that stage", r.data.updated ? "ok" : "info");
      setSelected([]); load();
    }
    catch (e) { toast(errMsg(e), "err"); }
  }

  const activeTags = [
    minScore > 0 && { k: "min", label: `Min score ≥ ${minScore}`, clear: () => setMinScore(0) },
    maxCar < 40 && { k: "car", label: `Cost/ability ≤ ${maxCar} BHD/pt`, clear: () => setMaxCar(40) },
    exp && { k: "exp", label: EXP.find((e) => e.v === exp)?.label, clear: () => setExp("") },
    edu && { k: "edu", label: `Education ≥ ${edu}`, clear: () => setEdu("") },
    status && { k: "st", label: `Status: ${STATUS[status]?.label || status}`, clear: () => { setStatus(""); sp.delete("status"); setSp(sp); } },
    q && { k: "q", label: `"${q}"`, clear: () => { setQ(""); sp.delete("q"); setSp(sp); } },
  ].filter(Boolean) as { k: string; label: string; clear: () => void }[];

  if (!job) return jobs.length || !loaded ? <Loading /> : (
    <div className="p-gutter"><div className="card"><Empty icon="work_off" title="No job postings yet"
      hint="An HR Manager needs to create a requisition before candidates can be ranked." /></div></div>);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / PER));

  return (
    <div className="flex flex-col w-full">
      <section className="px-gutter py-space-md bg-surface-container-low flex flex-col gap-space-md">
        <PageHeader
          eyebrow={<><span className="uppercase tracking-wider">Batch reference</span><span className="text-outline">/</span>
            <span className="text-primary font-bold">{job.code}</span><span className="px-space-xs py-0.5 rounded bg-surface-container-high text-secondary">Active evaluation run</span></>}
          title={job.title}
          chips={<>
            <span className="pill bg-surface-container-highest text-on-surface">{job.evaluated_count} evaluated</span>
            <span className="pill bg-secondary-container/20 text-secondary"><span className="w-1.5 h-1.5 rounded-full bg-secondary" />{job.recommended_count} recommended (≥{job.threshold})</span>
          </>}
          actions={<>
            <button className="btn-secondary" disabled={selected.length < 2} onClick={() => nav(`/benchmark?ids=${selected.join(",")}`)}>
              <Icon n="compare_arrows" className="text-primary" />Compare selected <span className="px-1.5 rounded bg-primary-container text-on-primary-container font-mono text-label-sm">{selected.length}/4</span></button>
            <button className="btn-secondary" onClick={() => download(`/applications/export.csv?job_id=${job.job_id}`, "leaderboard.csv")}><Icon n="file_download" />Export CSV</button>
            {manager && <button className="btn-secondary" disabled={!selected.length} onClick={() => bulk("shortlisted")}><Icon n="star" />Shortlist ({selected.length})</button>}
            <button className="btn-emerald" disabled={!selected.length} onClick={() => setQueue([...selected])}><Icon n="event_available" />Schedule interviews ({selected.length})</button>
          </>} />

        <div className="bg-surface-container p-space-md rounded-xl shadow-sm flex flex-col gap-space-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-space-md items-end">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between font-mono text-label-sm text-on-surface-variant"><span>Min suitability</span><span className="text-secondary font-bold text-label-md">≥ {minScore}</span></div>
              <input type="range" min={0} max={98} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex justify-between font-mono text-label-sm text-on-surface-variant"><span>Max cost/ability</span><span className="text-tertiary font-bold text-label-md">{maxCar >= 40 ? "any" : `≤ ${maxCar}`}</span></div>
              <input type="range" min={8} max={40} value={maxCar} onChange={(e) => setMaxCar(Number(e.target.value))} style={{ accentColor: "#ffb95f" }} />
            </div>
            <Sel label="Experience tier" value={exp} onChange={setExp} opts={EXP} />
            <Sel label="Education min" value={edu} onChange={setEdu} opts={[{ v: "", label: "Any education" }, { v: "diploma", label: "Diploma" }, { v: "bachelor", label: "Bachelor's" }, { v: "master", label: "Master's / Postgrad" }, { v: "phd", label: "Ph.D." }]} />
            <Sel label="Status" value={status} onChange={setStatus} opts={[{ v: "", label: "All statuses" }, ...Object.entries(STATUS).map(([v, s]) => ({ v, label: s.label }))]} />
            <div className="flex flex-col gap-1">
              <span className="font-mono text-label-sm text-on-surface-variant">Skills / keywords</span>
              <div className="flex items-center h-9 px-space-sm rounded-lg bg-surface-container-high gap-1.5">
                <Icon n="filter_alt" className="text-outline text-base" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. React, Docker…" className="w-full bg-transparent outline-none text-body-sm" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-space-xs flex-wrap pt-1">
            <span className="font-mono text-label-sm text-outline uppercase tracking-wider">Active criteria:</span>
            {activeTags.length === 0 && <span className="font-mono text-label-sm text-on-surface-variant">none</span>}
            {activeTags.map((t) => <span key={t.k} className="chip-neutral text-on-surface">{t.label}<button onClick={t.clear}><Icon n="close" className="text-xs hover:text-on-surface" /></button></span>)}
            {activeTags.length > 0 && <button className="font-mono text-label-sm text-primary hover:underline ml-1"
              onClick={() => { setMinScore(0); setMaxCar(40); setExp(""); setEdu(""); setStatus(""); setQ(""); setSp({}); }}>Reset all</button>}
            <span className="ml-auto flex items-center gap-1 font-mono text-label-sm text-on-surface-variant">Sort
              <select className="bg-transparent text-on-surface outline-none" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="rank">Rank</option><option value="car">Cost/ability</option><option value="recent">Most recent</option><option value="name">Name</option></select></span>
          </div>
        </div>
      </section>

      <div className="w-full px-gutter py-space-md grid grid-cols-12 gap-space-lg items-start">
        <div className={cls("col-span-12 flex flex-col gap-space-md", drawerId ? "xl:col-span-8" : "xl:col-span-12")}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-md">
            <Tile label="Batch top score" value={fmt(stats.top?.suitability_score)} unit="/ 100" tone="text-secondary" foot={stats.top?.candidate?.name} />
            <Tile label="Optimal cost-ability" value={fmt(stats.best?.cost_to_ability_ratio, 2)} unit="BHD/pt" tone="text-secondary" foot={stats.best ? `${stats.best.candidate?.name}` : "—"} />
            <Tile label="Avg cost-ability (page)" value={fmt(stats.avgCar, 2)} unit="BHD/pt" tone="text-tertiary" foot="Salary ÷ score" />
            <Tile label="Showing" value={String(data?.total ?? "—")} unit="candidates" tone="text-on-surface" foot={`threshold ${job.threshold}`} />
          </div>

          <div className="bg-surface-container rounded-xl shadow-xl overflow-hidden flex flex-col">
            <div className="p-space-md bg-surface-container-high/60 flex items-center justify-between flex-wrap gap-space-sm">
              <div className="flex items-center gap-space-sm"><span className="text-headline-sm font-semibold">Ranked Candidate Evaluation Stream</span>
                <span className="chip-indigo">Showing {(page - 1) * PER + (items.length ? 1 : 0)}–{(page - 1) * PER + items.length} of {data?.total ?? 0}</span></div>
              <span className="flex items-center gap-space-xs font-mono text-label-sm text-on-surface-variant"><Icon n="auto_awesome" className="text-sm text-primary" />Sorted by weighted LLM score</span>
            </div>
            {!data ? <Loading /> : items.length === 0 ? <Empty icon="person_search" title="No candidates match these filters" hint="Relax the criteria or upload more resumes." /> : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead><tr className="bg-surface-container-lowest">
                    <th className="th w-10 text-center" />
                    <th className="th w-14 text-center">Rank</th><th className="th min-w-[230px]">Candidate</th><th className="th w-32">Suitability</th>
                    <th className="th min-w-[170px]">Competency breakdown</th><th className="th w-36">Cost/Ability · salary</th>
                    <th className="th min-w-[170px]">Signals & gaps</th><th className="th w-28">Status</th>
                  </tr></thead>
                  <tbody className="text-body-sm">
                    {items.map((a) => {
                      const c = a.candidate!; const t = scoreTone(a.suitability_score, job.threshold); const ct = carTone(a.cost_to_ability_ratio);
                      const ev = a.evaluation; const crit = ev?.criteria || [];
                      const matched = crit.flatMap((x) => x.matched || []).slice(0, 2); const gaps = (ev?.gaps || []).slice(0, 1);
                      return (
                        <tr key={a.application_id} onClick={() => setDrawerId(a.application_id)}
                          className={cls("cursor-pointer transition-colors h-[52px]", a.status === "withdrawn" && "opacity-50", drawerId === a.application_id ? "bg-surface-container-highest/60" : "hover:bg-[#1E293B]/50")}>
                          <td className="td text-center" onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" className="w-4 h-4 accent-primary-container cursor-pointer" checked={selected.includes(a.application_id)}
                              disabled={a.suitability_score == null} onChange={() => toggle(a.application_id)} /></td>
                          <td className="td text-center"><span className={cls("inline-flex items-center justify-center w-7 h-7 rounded-full font-mono text-label-md font-bold",
                            a.rank === 1 ? "bg-secondary-container/20 text-secondary" : "bg-surface-container-high text-on-surface")}>{a.rank ? `#${a.rank}` : "—"}</span></td>
                          <td className="td"><div className="flex items-center gap-space-sm">
                            <Avatar text={c.initials} badge={c.file_type} tone={a.rank === 1 ? "bg-primary-container text-on-primary-container" : "bg-surface-variant text-on-surface"} />
                            <div className="flex flex-col min-w-0">
                              <span className="flex items-center gap-1.5"><span className="text-headline-sm font-semibold truncate">{c.name}</span>
                                {c.verified && <Icon n="verified" className="text-sm text-secondary" />}{a.finalized && <Icon n="lock" className="text-sm text-outline" />}
                                <span className={a.source === "platform" ? "chip-indigo" : "chip-neutral"} title={a.source === "platform" ? "Applied through LIRES" : "CV uploaded by your team"}>{a.source === "platform" ? "Applied" : "Uploaded"}</span></span>
                              <span className="text-on-surface-variant truncate">{c.current_title || "—"}</span>
                              <span className="text-outline font-mono text-label-sm truncate">{c.email || "no email"} · {fmt(c.years_experience)} yrs</span>
                            </div></div></td>
                          <td className="td"><div className="flex flex-col gap-1">
                            <div className="flex items-baseline justify-between gap-2 whitespace-nowrap"><span className={cls("font-mono text-label-lg font-bold", t.text)}>{fmt(a.suitability_score)}</span>
                              <span className={cls("font-mono text-label-sm", t.text)}>{ev?.tier && `Tier ${ev.tier}`}</span></div>
                            <ScoreBar value={a.suitability_score} threshold={job.threshold} className="h-2" />
                            {a.status === "processing" ? <span className="text-outline font-mono text-label-sm whitespace-nowrap">{a.stage_note}</span>
                              : ev?.recommendation?.verdict ? <span className={cls(fitTone(ev.recommendation.level), "w-fit")} title="Fit for this job (AI recommendation, advisory)">{ev.recommendation.verdict}</span>
                              : <span className="text-outline font-mono text-label-sm whitespace-nowrap">{t.label}</span>}</div></td>
                          <td className="td"><div className="flex flex-col gap-1.5">
                            <div className="flex flex-wrap gap-x-2 font-mono text-label-sm text-on-surface-variant">
                              {crit.slice(0, 3).map((x) => <span key={x.name} title={x.name}>{x.name.split(/[ &(]/)[0]}: {fmt(x.score, 0)}</span>)}</div>
                            <div className="flex gap-0.5 h-1.5 w-full bg-surface-container-lowest rounded-full overflow-hidden">
                              {crit.map((x, i) => <div key={i} className={scoreTone(x.score, job.threshold).bar} style={{ width: `${x.max_points}%`, opacity: 0.35 + x.score / 160 }} title={`${x.name}: ${x.score}`} />)}</div></div></td>
                          <td className="td"><div className="flex flex-col whitespace-nowrap">
                            <span className="flex items-baseline gap-1"><span className={cls("font-mono text-label-lg font-bold", ct.text)}>{fmt(a.cost_to_ability_ratio, 2)}</span><span className="font-mono text-label-sm text-outline">BHD/pt</span></span>
                            <span className="font-mono text-label-sm text-on-surface-variant">{bhd(a.salary_used)}{a.salary_source === "market" ? " (mkt)" : ""}</span>
                            <span className={cls(ct.chip, "w-fit mt-0.5")}>{ct.label}</span></div></td>
                          <td className="td"><div className="flex flex-wrap gap-1">
                            {matched.map((m) => <span key={m} className="chip-emerald">+ {m}</span>)}
                            {gaps.map((g) => <span key={g.skill} className={g.impact === "high" ? "chip-crimson" : "chip-amber"}>- {g.skill}</span>)}</div></td>
                          <td className="td"><span className={STATUS[a.status]?.chip || "chip-neutral"}>{STATUS[a.status]?.label || a.status}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="p-space-md bg-surface-container-lowest flex items-center justify-between flex-wrap gap-space-sm font-mono text-label-sm text-on-surface-variant">
              <span>Page {page} of {pages} · <span className="text-secondary">ranks computed server-side per batch</span></span>
              <div className="flex items-center gap-space-xs">
                <button className="px-space-sm py-1 rounded bg-surface-container-high disabled:text-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                {Array.from({ length: pages }, (_, i) => i + 1).slice(Math.max(0, page - 3), page + 2).map((p) => (
                  <button key={p} onClick={() => setPage(p)} className={cls("px-space-sm py-1 rounded", p === page ? "bg-primary-container text-on-primary-container font-bold" : "bg-surface-container-high hover:bg-surface-bright text-on-surface")}>{p}</button>))}
                <button className="px-space-sm py-1 rounded bg-surface-container-high disabled:text-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          </div>
        </div>

        {drawerId && <Drawer id={drawerId} threshold={job.threshold} onClose={() => setDrawerId(null)} onChanged={load} />}
        <InterviewDialog open={queue.length > 0} applicationId={queue[0]}
          candidateName={items.find((x) => x.application_id === queue[0])?.candidate?.name + (queue.length > 1 ? ` (${queue.length - 1} more after this)` : "")}
          onClose={() => setQueue((q) => q.slice(1))}
          onDone={() => { setSelected([]); load(); }} />
      </div>
    </div>
  );
}

function Sel({ label, value, onChange, opts }: { label: string; value: string; onChange: (v: string) => void; opts: { v: string; label?: string }[] }) {
  return (
    <label className="flex flex-col gap-1"><span className="font-mono text-label-sm text-on-surface-variant">{label}</span>
      <select className="h-9 px-space-sm rounded-lg bg-surface-container-high text-on-surface text-body-sm outline-none cursor-pointer" value={value} onChange={(e) => onChange(e.target.value)}>
        {opts.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select></label>
  );
}

function Tile({ label, value, unit, tone, foot }: { label: string; value: string; unit: string; tone: string; foot?: string }) {
  return (
    <div className="bg-surface-container p-space-md rounded-xl shadow-sm flex flex-col gap-1">
      <span className="label">{label}</span>
      <div className="flex items-baseline gap-space-xs"><span className={cls("font-mono text-headline-md font-bold", tone)}>{value}</span><span className="text-outline font-mono text-label-sm">{unit}</span></div>
      <span className="text-on-surface-variant font-mono text-label-sm truncate">{foot || "—"}</span>
    </div>
  );
}

function Drawer({ id, threshold, onClose, onChanged }: { id: number; threshold: number; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [a, setA] = useState<Application | null>(null);
  const [busy, setBusy] = useState("");
  const [iv, setIv] = useState<Interview | null>(null);
  const [plan, setPlan] = useState(false);
  const ivReq = useRef(0);
  const loadIv = () => {  // only the latest request may update the panel (no stale responses)
    const n = ++ivReq.current;
    return api.get("/interviews?when=all").then((r) => {
      if (n === ivReq.current) setIv(r.data.items.find((x: Interview) => x.application_id === id && ["scheduled", "confirmed", "reschedule_requested"].includes(x.status)) || null);
    });
  };
  useEffect(() => { setA(null); setIv(null); api.get(`/applications/${id}`).then((r) => setA(r.data.application)); loadIv(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function stage(status: string) {
    setBusy(status);
    try { const r = await api.patch(`/applications/${id}`, { status }); setA((x) => ({ ...x!, status: r.data.application.status })); toast(`Moved to ${STATUS[status].label}`); onChanged(); }
    catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  async function pdf() {
    setBusy("pdf");
    try {
      let rid = a?.report_id;
      if (!rid) { const r = await api.post(`/applications/${id}/report`); rid = r.data.report.report_id; }
      await download(`/reports/${rid}/pdf`, "report.pdf");
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  return (
    <div className="col-span-12 xl:col-span-4 bg-surface-container rounded-xl shadow-2xl flex flex-col overflow-hidden xl:sticky xl:top-[148px]">
      {!a ? <Loading /> : (() => {
        const c = a.candidate!; const ev = a.evaluation; const b = a.benchmark; const t = scoreTone(a.suitability_score, threshold); const ct = carTone(a.cost_to_ability_ratio, b?.market.market_car || 20);
        return <>
          <div className="p-space-md bg-surface-container-high flex items-start justify-between">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-12 h-12 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center text-headline-md font-bold shadow-md">{c.initials}</div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5"><span className="text-headline-md font-bold truncate">{c.name}</span>{a.rank && <span className="chip-emerald font-bold">#{a.rank} batch</span>}</div>
                <span className="text-on-surface-variant text-body-sm truncate">{c.current_title}</span>
                <span className="text-outline font-mono text-label-sm">{c.location} · {fmt(c.years_experience)} yrs · {c.education}</span>
              </div>
            </div>
            <button className="btn-icon" onClick={onClose}><Icon n="close" className="text-base" /></button>
          </div>
          <div className="p-space-md flex flex-col gap-space-md overflow-y-auto max-h-[calc(100vh-330px)]">
            {a.status === "failed" ? <div className="chip-crimson whitespace-normal p-space-sm">{a.error}</div> : a.suitability_score == null ? <div className="flex items-center gap-2 font-mono text-label-md"><Spinner />{a.stage_note}</div> : <>
              <div className="grid grid-cols-2 gap-space-sm">
                <div className="bg-surface-container-lowest p-space-sm rounded-lg"><span className="label">Overall suitability</span>
                  <div className="flex items-baseline gap-1"><span className={cls("font-mono text-headline-lg font-bold", t.text)}>{fmt(a.suitability_score)}</span><span className="text-outline font-mono text-label-sm">/ 100</span></div>
                  <span className={cls("font-mono text-label-sm", t.text)}>{ev?.recommendation?.verdict}</span></div>
                <div className="bg-surface-container-lowest p-space-sm rounded-lg"><span className="label">Cost-to-ability</span>
                  <div className="flex items-baseline gap-1"><span className={cls("font-mono text-headline-lg font-bold", ct.text)}>{fmt(a.cost_to_ability_ratio, 2)}</span><span className="text-outline font-mono text-label-sm">BHD/pt</span></div>
                  <span className={cls("font-mono text-label-sm", ct.text)}>{ct.label}</span></div>
              </div>
              <div className="bg-surface-container-high/40 p-space-sm rounded-lg flex flex-col gap-1">
                <div className="flex items-center justify-between font-mono text-label-sm"><span className="flex items-center gap-1 font-semibold text-primary"><Icon n="calculate" className="text-sm" />Cost-to-Ability calculation</span><span className="text-outline">Eq. 2.3.4</span></div>
                <div className="p-space-xs bg-surface-container-lowest rounded font-mono text-label-sm flex justify-between"><span>{bhd(a.salary_used)} ÷ {fmt(a.suitability_score)} pts</span><span className={cls("font-bold", ct.text)}>= {fmt(a.cost_to_ability_ratio, 2)} BHD/pt</span></div>
                {b && <p className="text-body-sm text-on-surface-variant">Salary {a.salary_source === "market" ? "estimated from market P50" : "stated in resume"}; {b.market.salary_delta_pct != null && `${b.market.salary_delta_pct > 0 ? "+" : ""}${fmt(b.market.salary_delta_pct)}% vs market median (${bhd(b.market.salary_p50)}).`} Market ratio ≈ {fmt(b.market.market_car, 2)}.</p>}
              </div>
              <div className="flex flex-col gap-space-xs">
                <span className="flex items-center gap-1 text-headline-sm font-semibold"><Icon n="neurology" className="text-base text-primary" />AI Executive Synopsis</span>
                <div className="p-space-md rounded-xl bg-surface-container-low text-on-surface-variant text-body-md shadow-inner flex flex-col gap-space-sm">
                  <p>{ev?.summary}</p>
                  <div className="p-space-xs bg-surface-container rounded-lg flex items-center gap-2"><Icon n="thumb_up" className="text-secondary text-sm" />
                    <span className="font-mono text-label-sm text-on-surface">Recommendation: {ev?.recommendation?.action}</span></div>
                  <span className="font-mono text-label-sm text-outline">Engine: {ev?.engine}</span>
                </div>
              </div>
              <div className="flex flex-col gap-space-sm">
                <span className="text-headline-sm font-semibold">Evaluated competency dimensions</span>
                {ev?.criteria.map((x) => (
                  <div key={x.name} className="flex flex-col gap-1">
                    <div className="flex justify-between font-mono text-label-sm text-on-surface-variant"><span className="truncate">{x.name} <span className="text-outline">({x.weight}%)</span></span>
                      <span className={cls("font-bold", scoreTone(x.score, threshold).text)}>{fmt(x.score, 0)}%</span></div>
                    <ScoreBar value={x.score} threshold={threshold} className="h-2" />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-space-xs">
                <div className="flex items-center justify-between"><span className="text-headline-sm font-semibold">Skill gap analysis</span>
                  <span className="chip-neutral text-secondary font-bold">{ev?.criteria.reduce((s, x) => s + x.matched.length, 0)}/{ev?.criteria.reduce((s, x) => s + x.matched.length + x.missing.length, 0)} matched</span></div>
                {ev?.criteria.flatMap((x) => x.matched.map((m) => ({ m, ok: true }))).slice(0, 4).map(({ m }) => (
                  <div key={m} className="flex items-center justify-between p-space-xs rounded bg-surface-container-lowest"><span className="flex items-center gap-2 text-body-sm"><Icon n="check_circle" className="text-secondary text-sm" />{m}</span><span className="font-mono text-label-sm text-secondary">Evidenced</span></div>))}
                {ev?.gaps.slice(0, 3).map((g) => (
                  <div key={g.skill} className="flex items-center justify-between p-space-xs rounded bg-surface-container-lowest"><span className="flex items-center gap-2 text-body-sm"><Icon n="warning" className={cls("text-sm", g.impact === "high" ? "text-error" : "text-tertiary")} />{g.skill}</span><span className={cls("font-mono text-label-sm", g.impact === "high" ? "text-error" : "text-tertiary")}>{g.impact} impact</span></div>))}
              </div>
              {b && <div className="bg-surface-container-lowest p-space-md rounded-xl flex flex-col gap-space-sm">
                <span className="text-headline-sm font-semibold flex items-center gap-1.5"><Icon n="finance" className="text-base text-primary" />Multi-level benchmark</span>
                <div className="flex flex-col gap-2 font-mono text-label-sm text-on-surface-variant">
                  <Row l="Local batch standing" r={`#${b.local.rank} of ${b.local.batch_size} · P${fmt(b.local.percentile, 0)}`} tone="text-secondary" />
                  <Row l="Organisational percentile" r={`P${fmt(b.organizational.percentile, 0)} of ${b.organizational.population}`} />
                  <Row l="Market suitability median" r={`${fmt(b.market.median_suitability)} (${b.market.score_delta >= 0 ? "+" : ""}${fmt(b.market.score_delta)})`} tone="text-primary" />
                  <Row l="Salary vs market P50" r={b.market.salary_delta_pct != null ? `${b.market.salary_delta_pct > 0 ? "+" : ""}${fmt(b.market.salary_delta_pct)}%` : "—"} tone={(b.market.salary_delta_pct || 0) <= 0 ? "text-secondary" : "text-tertiary"} />
                  <span className="text-outline">Source: {b.market.source}</span>
                </div></div>}
            </>}
          </div>
          <div className="p-space-md bg-surface-container-high flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-xs">
              <button className="btn-primary flex-1" onClick={pdf} disabled={!!busy || a.suitability_score == null}>{busy === "pdf" ? <Spinner className="text-white" /> : <Icon n="download" />}Export PDF report</button>
              <button className="btn-icon h-[38px] w-[38px]" title="Full dossier" disabled={!a.report_id} onClick={() => nav(`/reports/${a.report_id}`)}><Icon n="open_in_new" className="text-base" /></button>
              <button className="btn-icon h-[38px] w-[38px]" title="Parsed profile" onClick={() => nav(`/candidates/${a.candidate_id}`)}><Icon n="fact_check" className="text-base" /></button>
            </div>
            {iv && (
              <div className="rounded-lg bg-primary-container/15 border border-primary/30 p-space-sm flex items-center justify-between gap-space-sm">
                <span className="text-body-sm"><Icon n="event" className="text-sm text-primary" /> {dateTime(iv.scheduled_at)} · <span className={IV_STATUS[iv.status].chip}>{IV_STATUS[iv.status].label}</span>
                  {iv.candidate_response && <span className="block text-on-surface-variant">“{iv.candidate_response}”</span>}</span>
                <button className="btn-ghost" onClick={() => setPlan(true)}>Reschedule</button>
              </div>
            )}
            {a.status === "withdrawn" && <span className="chip-neutral justify-center">The candidate withdrew this application</span>}
            {a.suitability_score != null && a.status !== "withdrawn" && !iv && ["evaluated", "shortlisted", "hold", "interview"].includes(a.status) && (
              <button className="btn bg-secondary-container/20 hover:bg-secondary-container/30 text-secondary h-8 font-mono text-label-md" onClick={() => setPlan(true)}><Icon n="event_available" className="text-sm" />Schedule interview</button>
            )}
            <InterviewDialog open={plan} onClose={() => setPlan(false)} applicationId={id} existing={iv} candidateName={c.name}
              onDone={(saved) => { ivReq.current++; setIv(saved); api.get(`/applications/${id}`).then((r) => setA(r.data.application)); onChanged(); }} />
            {can("manager") && a.suitability_score != null && a.status !== "withdrawn" && (
              <div className="grid grid-cols-3 gap-space-xs">
                <button className="btn bg-surface-container hover:bg-surface-bright h-8 font-mono text-label-md" onClick={() => stage("hired")} disabled={!!busy}><Icon n="workspace_premium" className="text-sm" />Offer</button>
                <button className="btn bg-surface-container hover:bg-surface-bright h-8 font-mono text-label-md" onClick={() => stage("shortlisted")} disabled={!!busy}>Shortlist</button>
                <button className="btn bg-surface-container hover:bg-surface-bright hover:text-error h-8 font-mono text-label-md" onClick={() => stage("rejected")} disabled={!!busy}>Decline</button>
              </div>
            )}
          </div>
        </>;
      })()}
    </div>
  );
}

const Row = ({ l, r, tone = "text-on-surface" }: { l: string; r: string; tone?: string }) =>
  <div className="flex justify-between items-center"><span>{l}</span><span className={cls("font-bold", tone)}>{r}</span></div>;
