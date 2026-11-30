import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, download, errMsg } from "../api/client";
import type { ReportDoc } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { ErrorBox, Icon, Loading, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { bhd, carTone, cls, dateTime, fmt, scoreTone, STATUS } from "../lib/format";

const STAGES = [{ v: "interview", label: "Schedule Interview…" }, { v: "shortlisted", label: "Shortlist / HR Round" },
  { v: "hold", label: "Talent Pool / Hold" }, { v: "rejected", label: "Decline Candidate" }];

export default function ReportDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<ReportDoc | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [plan, setPlan] = useState(false);
  const [error, setError] = useState("");
  const manager = can("admin", "manager");

  const load = () => api.get(`/reports/${id}`).then((r) => { setD(r.data.report); setNotes(r.data.report.application?.notes || ""); }).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="p-gutter"><ErrorBox msg={error} /></div>;
  if (!d) return <Loading label="Assembling evaluation dossier…" />;
  const r = d.report, h = r.header, s = r.scores, app = d.application, b = r.benchmark;
  const t = scoreTone(s.suitability), ct = carTone(s.cost_to_ability_ratio, b.market.market_car || 20);
  const aid = d.application_id;

  async function act(kind: string, fn: () => Promise<any>, msg: string) {
    setBusy(kind);
    try { await fn(); toast(msg); await load(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  return (
    <div className="flex flex-col w-full">
      <section className="w-full px-gutter py-space-md bg-surface-container-lowest flex flex-col xl:flex-row xl:items-center xl:justify-between gap-space-md shadow-sm print:hidden">
        <div className="flex flex-col gap-space-xs">
          <nav className="flex items-center gap-space-xs font-mono text-label-sm text-outline flex-wrap">
            <Link to="/reports" className="hover:text-primary">Evaluation Reports</Link><span>/</span><span className="text-on-surface-variant">{h.job_code}</span><span>/</span>
            <span className="text-on-surface font-semibold">{h.candidate_name}</span>
            <span className="px-space-xs py-0.5 rounded bg-surface-container text-primary-fixed-dim uppercase">Dossier #REP-{d.report_id}</span>
          </nav>
          <div className="flex items-center gap-space-sm flex-wrap font-mono text-label-sm">
            <span className="inline-flex items-center gap-1.5 px-space-xs py-0.5 rounded bg-surface-container text-on-surface-variant"><Icon n="fingerprint" className="text-sm text-outline" />sha256 {d.content_hash.slice(0, 10)}…{d.content_hash.slice(-4)}
              <span className={d.integrity_ok ? "text-secondary" : "text-error"}>{d.integrity_ok ? "verified" : "MISMATCH"}</span></span>
            {d.finalized ? <span className="pill bg-secondary-container/20 text-secondary text-label-sm"><span className="w-1.5 h-1.5 rounded-full bg-secondary" />Finalized & immutable (NFR-08)</span>
              : <span className="pill bg-tertiary-container/20 text-tertiary text-label-sm">Draft — re-generated on re-evaluation</span>}
            <span className="inline-flex items-center gap-1.5 px-space-sm py-0.5 rounded bg-surface-container text-primary"><Icon n="neurology" className="text-sm" />{r.audit.engine}</span>
          </div>
        </div>
        <div className="flex items-center gap-space-sm flex-wrap">
          <button className="btn-ghost" onClick={() => download(`/reports/${d.report_id}/json`, "report.json")}><Icon n="data_object" className="text-base" />JSON</button>
          <button className="btn-ghost" onClick={() => download(`/reports/${d.report_id}/csv`, "report.csv")}><Icon n="table_view" className="text-base" />CSV</button>
          <button className="btn-ghost" onClick={() => window.print()}><Icon n="print" className="text-base" />Print</button>
          {!d.finalized && <button className="btn-secondary" disabled={!!busy} onClick={() => act("regen", () => api.post(`/applications/${aid}/report`), "Report regenerated")}>
            {busy === "regen" ? <Spinner /> : <Icon n="refresh" />}Regenerate</button>}
          {manager && !d.finalized && <button className="btn-secondary" disabled={!!busy}
            onClick={() => confirm("Finalize this evaluation? It becomes immutable and can no longer be re-scored.") && act("fin", () => api.post(`/applications/${aid}/finalize`), "Evaluation finalized")}>
            {busy === "fin" ? <Spinner /> : <Icon n="lock" />}Finalize</button>}
          <button className="btn-primary" onClick={() => download(`/reports/${d.report_id}/pdf`, "report.pdf")}><Icon n="picture_as_pdf" />Export formatted PDF</button>
        </div>
      </section>

      <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
        <section className="w-full bg-surface-container rounded-xl p-space-lg shadow-xl relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-primary/5 blur-3xl pointer-events-none" />
          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-center">
            <div className="lg:col-span-5 flex items-start gap-space-md min-w-0">
              <div className="relative flex-shrink-0">
                <div className="w-20 h-20 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center text-headline-lg font-bold shadow-md">{app.candidate?.initials}</div>
                <span className="absolute -bottom-2 -right-2 px-space-xs py-0.5 rounded bg-surface-container-lowest text-secondary font-mono text-label-sm font-semibold">#{s.rank} RANK</span>
              </div>
              <div className="flex flex-col min-w-0 gap-0.5">
                <div className="flex items-center gap-space-xs flex-wrap"><h1 className="text-headline-lg font-bold tracking-tight">{h.candidate_name}</h1>
                  {app.candidate?.verified && <span className="chip-emerald"><Icon n="verified" className="text-xs" />Verified profile</span>}</div>
                <p className="text-body-md text-primary font-medium truncate">{h.job_title} (Req #{h.job_code})</p>
                <div className="flex items-center gap-space-xs text-on-surface-variant text-body-sm"><Icon n="location_on" className="text-sm text-outline" />{h.location || "—"}<span className="text-outline-variant">•</span>{h.current_title}</div>
                <div className="flex items-center gap-space-md font-mono text-label-sm text-outline mt-space-xs flex-wrap">
                  {h.email && <a className="hover:text-primary flex items-center gap-1" href={`mailto:${h.email}`}><Icon n="mail" className="text-sm" />{h.email}</a>}
                  {h.phone && <span className="flex items-center gap-1"><Icon n="call" className="text-sm" />{h.phone}</span>}
                  <span className="flex items-center gap-1"><Icon n="tag" className="text-sm" />{h.tracking_code}</span>
                </div>
              </div>
            </div>
            <div className="lg:col-span-3 flex flex-col gap-space-xs">
              <div className="flex flex-wrap gap-1.5 font-mono text-label-sm">
                <span className="px-space-sm py-1 rounded bg-surface-container-high">{fmt(h.years_experience)} yrs experience</span>
                <span className="px-space-sm py-1 rounded bg-surface-container-high">{h.education || "Education n/a"}</span>
                <span className="px-space-sm py-1 rounded bg-surface-container-high text-primary">Expected: {bhd(s.salary_used)}{s.salary_source === "market" ? " (market est.)" : ""}</span>
                <span className={cls("px-space-sm py-1 rounded bg-surface-container-high", STATUS[app.status]?.chip.includes("emerald") ? "text-secondary" : "")}>Stage: {STATUS[app.status]?.label}</span>
              </div>
              <div className="flex items-center gap-2 mt-1"><span className="label">Cohort percentile:</span><span className="font-mono text-label-md text-secondary font-bold">P{fmt(s.percentile, 0)} (#{s.rank} of {s.batch_size})</span></div>
            </div>
            <div className="lg:col-span-4 flex items-center justify-between lg:justify-end gap-space-md">
              <Gauge label="Suitability" value={fmt(s.suitability)} unit="/100" tone={t.text} chip={`Tier ${s.tier}`} />
              <Gauge label="Cost / score" value={fmt(s.cost_to_ability_ratio, 2)} unit="BHD/pt" tone={ct.text} chip={s.car_band?.label} />
              <div className="hidden sm:flex flex-col gap-1.5 items-end text-right">
                <div className={cls("inline-flex items-center gap-1.5 px-space-sm py-1 rounded text-headline-sm font-bold shadow-md",
                  r.recommendation?.level === "decline" ? "bg-error-container text-error" : r.recommendation?.level === "consider" ? "bg-tertiary-container text-tertiary" : "bg-secondary text-on-secondary")}>
                  <Icon n={r.recommendation?.level === "decline" ? "cancel" : "check_circle"} className="text-base" />{r.recommendation?.verdict}</div>
                <span className="font-mono text-label-sm text-on-surface-variant">{b.market.salary_delta_pct != null && `${b.market.salary_delta_pct > 0 ? "+" : ""}${fmt(b.market.salary_delta_pct)}% vs market P50 (${bhd(b.market.salary_p50)})`}</span>
                <span className="font-mono text-label-sm text-primary">{r.recommendation?.action}</span>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div className="lg:col-span-7 flex flex-col gap-space-lg">
            <Article icon="psychology" title="Automated Executive Synopsis" right={<span className="chip-neutral">{r.audit.engine}</span>}>
              <p className="text-body-md text-on-surface-variant leading-relaxed">{r.synopsis}</p>
              <div className="grid grid-cols-3 gap-space-sm pt-space-xs">
                {[...r.criteria].sort((a, b2) => b2.score - a.score).slice(0, 3).map((c) => (
                  <div key={c.name} className="p-space-sm bg-surface-container-low rounded-lg flex flex-col">
                    <span className="label truncate" title={c.name}>{c.name}</span>
                    <span className={cls("text-headline-sm font-bold mt-0.5 font-mono", scoreTone(c.score).text)}>{fmt(c.score)} / 100</span>
                    <span className="font-mono text-label-sm text-on-surface-variant">weight {c.weight}%</span>
                  </div>
                ))}
              </div>
            </Article>

            <Article icon="tune" tone="text-secondary" title="Dimension-by-Dimension Competency Assessment" right={<span className="chip-neutral text-on-surface">Aggregate {fmt(s.suitability)}%</span>}>
              {r.criteria.map((c) => (
                <div key={c.name} className="flex flex-col gap-1.5 p-space-sm rounded-lg bg-surface-container-low hover:bg-surface-container-high/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0"><span className="text-headline-sm font-semibold truncate">{c.name}</span><span className="chip-neutral">Weight {c.weight}%</span>
                      {c.source === "heuristic" && <span className="chip-amber" title="Model skipped this criterion; deterministic evaluator filled it">fallback</span>}</div>
                    <div className="flex items-center gap-space-sm font-mono"><span className={cls("text-label-md font-bold", scoreTone(c.score).text)}>{fmt(c.score, 0)}%</span>
                      <span className="text-label-sm text-outline">({fmt(c.points, 2)} / {fmt(c.max_points, 0)} pts)</span></div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden"><div className={cls("h-full rounded-full", scoreTone(c.score).bar)} style={{ width: `${c.score}%` }} /></div>
                  <p className="text-body-sm text-on-surface-variant">{c.evidence}</p>
                  {(c.matched.length > 0 || c.missing.length > 0) && <div className="flex flex-wrap gap-1">
                    {c.matched.map((m) => <span key={m} className="chip-emerald">+ {m}</span>)}{c.missing.map((m) => <span key={m} className="chip-amber">- {m}</span>)}</div>}
                </div>
              ))}
            </Article>

            <Article icon="verified_user" tone="text-secondary" title="Key Strengths & Evidence">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
                {r.strengths.length ? r.strengths.map((x) => (
                  <div key={x.title} className="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-1">
                    <span className="text-headline-sm font-semibold">{x.title}</span><p className="text-body-sm text-on-surface-variant">{x.detail}</p></div>
                )) : <span className="text-body-sm text-on-surface-variant">No criterion reached the strength threshold (≥ 78).</span>}
              </div>
            </Article>

            <Article icon="biotech" tone="text-tertiary" title="Skill Gap Analysis & Interview Validation Questions"
              right={<span className={r.gaps.some((g) => g.impact === "high") ? "chip-crimson" : "chip-amber"}>{r.gaps.length} gaps identified</span>}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
                {r.gaps.map((g) => (
                  <div key={g.skill} className="p-space-md bg-surface-container-low rounded-lg flex flex-col gap-1">
                    <div className="flex items-center justify-between"><span className="text-headline-sm font-semibold">{g.skill}</span>
                      <span className={cls("chip", g.impact === "high" ? "chip-crimson" : g.impact === "medium" ? "chip-amber" : "chip-neutral")}>Impact: {g.impact}</span></div>
                    <p className="text-body-sm text-on-surface-variant">{g.detail}</p></div>
                ))}
              </div>
              <span className="label mt-space-xs">AI-generated probing questions for the live interview</span>
              {r.interview_questions.map((q, i) => (
                <div key={i} className="p-space-md bg-surface-container-lowest rounded-lg flex flex-col gap-1">
                  <div className="flex justify-between font-mono text-label-sm"><span className="text-primary font-bold">Question {String(i + 1).padStart(2, "0")} • {q.topic}</span></div>
                  <p className="text-body-md text-on-surface font-medium">“{q.question}”</p></div>
              ))}
            </Article>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-space-lg">
            <Article icon="stacked_line_chart" title="Multi-Level Benchmark Calibration" right={<span className="chip-neutral">FR-08 engine</span>}>
              <div className="p-space-md bg-surface-container-lowest rounded-lg flex flex-col gap-space-sm">
                <Cal label={`${h.candidate_name}`} v={s.suitability} tone="bg-secondary" bold />
                <Cal label={`Current batch ${h.job_code} (N=${b.local.batch_size})`} v={b.local.batch_avg} refv={s.suitability} tone="bg-outline" />
                <Cal label={`Organisation (N=${b.organizational.population})`} v={b.organizational.org_avg} refv={s.suitability} tone="bg-primary" />
                {b.organizational.historical_avg != null && <Cal label={`Other batches history (N=${b.organizational.historical_count})`} v={b.organizational.historical_avg} refv={s.suitability} tone="bg-primary/60" />}
                <Cal label="Market median suitability" v={b.market.median_suitability} refv={s.suitability} tone="bg-tertiary" />
              </div>
              <span className="font-mono text-label-sm text-outline">Market source: {b.market.source} · fetched {dateTime(b.market.fetched_at)}</span>
            </Article>

            <Article icon="payments" tone="text-secondary" title="Capital Efficiency Index" right={<span className={ct.chip}>{ct.label}</span>}>
              <div className="p-space-md bg-surface-container-lowest rounded-lg flex flex-col gap-space-sm text-body-sm">
                <KV k="Expected monthly compensation" v={bhd(s.salary_used)} />
                <KV k="Salary source" v={s.salary_source === "market" ? "Market P50 (not stated in resume)" : "Stated in resume"} />
                <KV k="Validated ability score" v={`${fmt(s.suitability)} points`} tone="text-secondary" />
                <div className="h-px bg-surface-container-high" />
                <div className="flex items-center justify-between"><span className="font-semibold">Cost per ability point</span><span className={cls("text-headline-md font-extrabold font-mono", ct.text)}>{fmt(s.cost_to_ability_ratio, 2)} BHD/pt</span></div>
              </div>
              <div className="flex flex-col gap-2 font-body text-body-sm text-on-surface-variant">
                <KV k="Batch average ratio" v={`${fmt(b.local.batch_avg_car, 2)} BHD/pt`} />
                <KV k="Market reference ratio (P50 ÷ median score)" v={`${fmt(b.market.market_car, 2)} BHD/pt`} />
                {b.local.batch_avg_car && s.cost_to_ability_ratio && <KV k="Advantage vs batch" v={`${fmt(100 * (1 - s.cost_to_ability_ratio / b.local.batch_avg_car))}%`}
                  tone={s.cost_to_ability_ratio <= b.local.batch_avg_car ? "text-secondary" : "text-tertiary"} />}
                <KV k="Market salary band P25 – P75" v={`${fmt(b.market.salary_p25, 0)} – ${fmt(b.market.salary_p75, 0)} BHD`} />
              </div>
              <div className="p-space-sm bg-surface-container-low rounded-lg font-mono text-label-sm text-outline">Formula: {s.formula} = {fmt(s.cost_to_ability_ratio, 2)} — lower means more ability per dinar.</div>
            </Article>

            <Article icon="policy" tone="text-outline" title="Audit & Ingestion Metadata" right={<Icon n="lock" className="text-secondary text-base" />}>
              <div className="flex flex-col font-mono text-label-sm text-on-surface-variant">
                <KV k="Ingested document" v={r.audit.document} /><KV k="Uploaded by" v={r.audit.uploaded_by} />
                <KV k="Submitted" v={dateTime(r.audit.submitted_at)} /><KV k="Evaluated" v={dateTime(r.audit.evaluated_at)} />
                <KV k="Processing time" v={r.audit.processing_ms != null ? `${(r.audit.processing_ms / 1000).toFixed(2)} s` : "—"} />
                <KV k="Parse engine" v={r.audit.parse_engine || "—"} />
                <KV k="Tokens (prompt / output)" v={r.audit.usage?.prompt_tokens ? `${r.audit.usage.prompt_tokens} / ${r.audit.usage.output_tokens}` : "local / n/a"} tone="text-primary" />
                <KV k="Generated by" v={`${d.generated_by_name} · ${dateTime(d.generated_at)}`} />
              </div>
            </Article>

            <InterviewDialog open={plan} onClose={() => setPlan(false)} applicationId={aid} candidateName={r.header.candidate_name}
              onDone={() => location.reload()} />
            <Article icon="how_to_reg" title="Hiring Committee Decision">
              {manager ? <>
                <span className="label">Active evaluation stage</span>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-container-lowest rounded-lg">
                  {STAGES.map((st) => (
                    <button key={st.v} disabled={!!busy || (st.v === "interview" && app.status === "interview")}
                      onClick={() => st.v === "interview" ? setPlan(true) : act(st.v, () => api.patch(`/applications/${aid}`, { status: st.v }), `Stage set: ${STATUS[st.v].label}`)}
                      className={cls("px-space-xs py-2 rounded text-center font-mono text-label-sm transition-all",
                        app.status === st.v ? "bg-primary-container text-on-primary-container font-bold shadow-sm" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high")}>{st.label}</button>
                  ))}
                </div>
              </> : <span className="font-mono text-label-sm text-on-surface-variant">Stage decisions are made by HR Managers. Current stage: {STATUS[app.status]?.label}</span>}
              <label className="flex flex-col gap-1"><span className="label">Committee notes</span>
                <textarea className="textarea" rows={3} placeholder="Interviewer notes or calibration tags…" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
              <button className="btn-secondary self-end" disabled={!!busy} onClick={() => act("notes", () => api.patch(`/applications/${aid}`, { notes }), "Notes saved to the audit trail")}>
                {busy === "notes" ? <Spinner /> : <Icon n="save" />}Save notes</button>
              <p className="font-mono text-label-sm text-outline">{r.disclaimer}</p>
            </Article>
          </div>
        </div>
      </div>
    </div>
  );
}

function Article({ icon, tone = "text-primary", title, right, children }: { icon: string; tone?: string; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <article className="bg-surface-container rounded-xl p-space-lg shadow-lg flex flex-col gap-space-md">
      <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-space-xs"><Icon n={icon} className={cls("text-xl", tone)} />
        <h2 className="text-headline-sm font-bold tracking-tight">{title}</h2></div>{right}</div>
      {children}
    </article>
  );
}
const Gauge = ({ label, value, unit, tone, chip }: { label: string; value: string; unit: string; tone: string; chip?: string }) => (
  <div className="flex flex-col items-center bg-surface-container-lowest p-space-md rounded-xl shadow-inner min-w-[124px]">
    <span className="label">{label}</span>
    <div className="flex items-baseline gap-0.5 mt-0.5"><span className={cls("text-headline-xl font-black tracking-tight font-mono", tone)}>{value}</span><span className="font-mono text-label-sm text-outline">{unit}</span></div>
    {chip && <span className="px-2 py-0.5 rounded-full bg-secondary-container/20 text-secondary font-mono text-label-sm font-semibold mt-1">{chip}</span>}
  </div>
);
const KV = ({ k, v, tone = "text-on-surface" }: { k: string; v: React.ReactNode; tone?: string }) =>
  <div className="flex items-center justify-between py-1 border-b border-surface-container-high/40 last:border-0 gap-2"><span className="text-outline">{k}</span><span className={cls("font-medium text-right truncate max-w-[60%]", tone)}>{v}</span></div>;
const Cal = ({ label, v, refv, tone, bold }: { label: string; v: number | null; refv?: number; tone: string; bold?: boolean }) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center justify-between font-mono text-label-sm"><span className={cls("flex items-center gap-1.5 truncate", bold ? "text-on-surface font-bold" : "text-on-surface-variant")}><span className={cls("w-2 h-2 rounded-full", tone)} />{label}</span>
      <span className="flex items-center gap-1"><span className={bold ? "text-secondary font-bold text-label-md" : "text-outline"}>{fmt(v)} pts</span>
        {refv != null && v != null && <span className={cls("font-semibold", refv - v >= 0 ? "text-secondary" : "text-error")}>({refv - v >= 0 ? "+" : ""}{fmt(refv - v)})</span>}</span></div>
    <div className={cls("w-full rounded-full bg-surface-container overflow-hidden", bold ? "h-3" : "h-2")}><div className={cls("h-full rounded-full", tone)} style={{ width: `${v || 0}%` }} /></div>
  </div>
);
