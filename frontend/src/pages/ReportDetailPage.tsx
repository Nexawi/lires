import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, download, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Application, ReportDoc } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { LevelBreakdown } from "../charts/LevelBreakdown";
import { LevelRows, levelsOf } from "../charts/Levels";
import { useAuth } from "../lib/auth";
import { bhd, dateTime, engineLabel, fmt } from "../lib/format";
import { ordinal } from "../lib/stats";
import { Button, Dialog, Field, Flag, FormAlert, Icon, PageHeader, PageSkeleton, ErrorState, Section, SkeletonText, StatusBadge, Textarea, useToast } from "../ui";
import { PoolScore, poolOf, StageActions, useActiveInterview } from "./staff/shared";

/** One evaluation as a report sheet: the result against the pool, the evidence, and the decision. */
export default function ReportDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const q = useApi<{ report: ReportDoc }>(keys.report(id!), `/reports/${id}`);
  const d = q.data?.report;
  const aq = useApi<{ application: Application }>(keys.application(d?.application_id ?? 0), `/applications/${d?.application_id}`, { enabled: !!d });
  const iv = useActiveInterview(d?.application_id ?? null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [plan, setPlan] = useState(false);
  const [finalize, setFinalize] = useState(false);
  useEffect(() => { if (d) setNotes(d.application?.notes || ""); }, [d?.report_id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isError) return <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} />;
  if (!d) return <PageSkeleton variant="detail" />;
  const r = d.report, h = r.header, s = r.scores, b = r.benchmark;
  const aid = d.application_id;
  const pool = aq.data?.application.pool;
  // reports made since the detailed comparison keep their own figures (frozen with the report); older ones use today's
  const stored = b?.organizational?.advanced !== undefined;
  const app = aq.data?.application ?? (d.application as Application);
  const refresh = () => Promise.all([q.refetch(), queryClient.invalidateQueries({ queryKey: keys.application(aid) })]);

  async function act(kind: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(kind);
    try { await fn(); toast(msg); await refresh(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); setFinalize(false); }
  }

  return (
    <>
      <Link to="/reports" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent print:hidden"><Icon n="arrow_back" className="text-[16px]" />Reports</Link>
      <PageHeader title={h.candidate_name}
        summary={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {d.finalized ? <StatusBadge status="hired" label="Final" /> : <StatusBadge status="evaluated" label="Draft" />}
          <span>{[h.job_title, h.job_code, h.tracking_code].filter(Boolean).join(" · ")}</span></span>}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="ghost" icon="table_view" onClick={() => download(`/reports/${d.report_id}/csv`, "report.csv")}>CSV</Button>
          <Button variant="ghost" icon="print" onClick={() => window.print()}>Print</Button>
          {!d.finalized && <Button busy={busy === "regen"} onClick={() => act("regen", () => api.post(`/applications/${aid}/report`), "Report regenerated")}>Regenerate</Button>}
          {can("manager") && !d.finalized && <Button icon="lock" onClick={() => setFinalize(true)}>Finalize</Button>}
          <Button variant="primary" icon="picture_as_pdf" onClick={() => download(`/reports/${d.report_id}/pdf`, "report.pdf")}>PDF</Button>
        </div>} />
      {!d.integrity_ok && <div className="mb-6"><FormAlert message="This report was changed after it was finalized." /></div>}
      {!d.finalized && <p className="mb-6 text-sm text-ink-3">Draft: it updates if the application is re-scored. Finalizing locks it.</p>}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-8">
          <Section title="Result" aside={!pool ? undefined : poolOf(pool.score).band ? `Shaded: middle half of ${pool.score.length} applicants` : "Too few applicants for a range"}>
            <div className="rounded-panel border border-line bg-surface">
              <div className="border-b border-line px-5 py-4">
                <div className="mb-2 flex items-baseline justify-between text-sm text-ink-2"><span>Suitability</span><span>Grade {s.tier}</span></div>
                <PoolScore value={s.suitability} pool={poolOf(pool?.score)} label="Score" size="md" />
                {r.recommendation?.verdict && <p className="mt-3 text-base"><span className="font-medium">{r.recommendation.verdict}.</span> <span className="text-ink-2">{r.recommendation.action}</span></p>}
              </div>
              <ul className="divide-y divide-line">
                {r.criteria.map((c) => (
                  <li key={c.name} className="px-5 py-3">
                    <div className="mb-1.5 flex items-baseline justify-between gap-4 text-base"><span className="font-medium">{c.name}
                      {c.source === "heuristic" && <span className="ml-2 text-sm font-normal text-ink-3">(backup scoring)</span>}</span>
                      <span className="num text-sm text-ink-3">weight {c.weight}% · {fmt(c.points, 1)} of {fmt(c.max_points, 0)} points</span></div>
                    <PoolScore value={c.score} pool={poolOf(pool?.criteria[c.name])} label={c.name} />
                    {c.evidence && <p className="mt-1.5 text-sm text-ink-2">{c.evidence}</p>}
                    {(c.matched.length > 0 || c.missing.length > 0) && <p className="mt-1 text-sm text-ink-3">
                      {c.matched.length > 0 && <>Shown: {c.matched.join(", ")}. </>}{c.missing.length > 0 && <>Not shown: {c.missing.join(", ")}.</>}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </Section>
          <Section title="Summary"><p className="max-w-[70ch] text-base">{r.synopsis}</p></Section>
          {r.strengths.length > 0 && <Section title="Strengths"><ul className="flex flex-col gap-2">
            {r.strengths.map((x) => <li key={x.title}><span className="font-medium">{x.title}.</span> <span className="text-ink-2">{x.detail}</span></li>)}</ul></Section>}
          {r.gaps.length > 0 && <Section title="Gaps"><ul className="flex flex-col gap-2">
            {r.gaps.map((g) => <li key={g.skill} className="flex gap-2">{g.impact === "high" ? <Flag kind="critical" className="mt-0.5" /> : <span className="w-[18px] shrink-0" />}
              <span><span className="font-medium">{g.skill}.</span> <span className="text-ink-2">{g.detail}</span></span></li>)}</ul></Section>}
          {r.interview_questions.length > 0 && <Section title="Questions for the interview"><ol className="flex list-decimal flex-col gap-2 pl-5">
            {r.interview_questions.map((x, i) => <li key={i}><span className="text-ink-3">{x.topic}: </span>{x.question}</li>)}</ol></Section>}
        </div>

        <div className="flex flex-col gap-8">
          <Section title="Cost to ability" aside="Lower is better value">
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 rounded-panel border border-line bg-surface px-5 py-4 text-base">
              <dt className="text-ink-2">BHD per point</dt><dd className="num text-lg font-semibold">{fmt(s.cost_to_ability_ratio, 2)}</dd>
              <dt className="text-ink-2">Salary</dt><dd className="num">{bhd(s.salary_used)}{s.salary_source === "market" ? " (market)" : ""}</dd>
              <dt className="text-ink-2">Applicants' average</dt><dd className="num">{fmt(b.local.batch_avg_car, 2)}</dd>
              <dt className="text-ink-2">Market reference</dt><dd className="num">{fmt(b.market.market_car, 2)}</dd>
              <dt className="text-ink-2">Market salary range</dt><dd className="num">{fmt(b.market.salary_p25, 0)}–{fmt(b.market.salary_p75, 0)} BHD</dd>
            </dl>
          </Section>
          <Section title="Compared with" aside={s.rank ? `${ordinal(s.rank)} of ${s.batch_size} for this job` : undefined}>
            <div className="rounded-panel border border-line bg-surface px-5 py-4">
              <LevelRows score={s.suitability} levels={levelsOf(b)} salaryDeltaPct={b.market?.salary_delta_pct} />
            </div>
          </Section>
          <Section title="Decision" className="print:hidden">
            <div className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2"><StatusBadge status={app.status} />
                {iv && <span className="num text-sm text-ink-2">Interview {dateTime(iv.scheduled_at)}</span>}</div>
              {app.suitability_score !== null && app.status !== "withdrawn" &&
                <Button icon="event" className="self-start" onClick={() => setPlan(true)}>{iv ? "Reschedule interview" : "Schedule interview"}</Button>}
              {aq.data && <StageActions a={aq.data.application} compact />}
              {!can("manager") && <p className="text-sm text-ink-3">Stage changes are made by HR managers.</p>}
              <Field label="Notes for the hiring team" hint="Saved to the audit trail">{(fid, dd) =>
                <Textarea id={fid} aria-describedby={dd} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
              <Button className="self-end" busy={busy === "notes"} onClick={() => act("notes", () => api.patch(`/applications/${aid}`, { notes }), "Notes saved")}>Save notes</Button>
            </div>
          </Section>
          <Section title="Record">
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1.5 text-sm">
              <dt className="text-ink-3">CV file</dt><dd className="break-all">{r.audit.document || "—"}</dd>
              <dt className="text-ink-3">Added by</dt><dd>{r.audit.uploaded_by || "—"}</dd>
              <dt className="text-ink-3">Submitted</dt><dd className="num">{dateTime(r.audit.submitted_at)}</dd>
              <dt className="text-ink-3">Scored</dt><dd className="num">{dateTime(r.audit.evaluated_at)} · {engineLabel(r.audit.engine)}</dd>
              <dt className="text-ink-3">Report</dt><dd className="num">{d.generated_by_name} · {dateTime(d.generated_at)}</dd>
            </dl>
            <p className="mt-4 text-sm text-ink-3">{r.disclaimer}</p>
          </Section>
        </div>
      </div>
      <Section title="Comparison in detail" className="mt-10" aside={stored ? "Figures as stored with this report" : "Current figures for this job, your company and the market"}>
        {stored ? <LevelBreakdown benchmark={b} score={s.suitability} jobScores={b.local?.scores ?? []} />
          : aq.data?.application.benchmark ? <LevelBreakdown benchmark={aq.data.application.benchmark} score={aq.data.application.suitability_score} jobScores={pool?.score ?? []} />
          : aq.isPending ? <SkeletonText lines={8} />
          : <p className="text-base text-ink-2">This report was made before the detailed comparison existed, and current figures couldn't be loaded. The candidate's Comparison tab has them.</p>}
      </Section>
      <InterviewDialog open={plan} onClose={() => setPlan(false)} applicationId={aid} existing={iv} candidateName={h.candidate_name}
        onDone={() => { queryClient.invalidateQueries({ queryKey: ["interviews"] }); refresh(); }} />
      <Dialog open={finalize} onClose={() => setFinalize(false)} title="Finalize this evaluation?"
        footer={<><Button onClick={() => setFinalize(false)}>Cancel</Button>
          <Button variant="primary" busy={busy === "fin"} onClick={() => act("fin", () => api.post(`/applications/${aid}/finalize`), "Evaluation finalized")}>Finalize</Button></>}>
        <p>The report is locked and the application can no longer be re-scored.</p>
      </Dialog>
    </>
  );
}
