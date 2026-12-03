/** Pieces shared by the recruiter pages: pool ranges, stage changes and the applicant summary panel. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { download, errMsg } from "../../api/client";
import { keys } from "../../api/keys";
import { useApi, useApiMutation } from "../../api/query";
import type { Application, Interview } from "../../api/types";
import { InterviewDialog } from "../../components/InterviewDialog";
import { useCvViewer } from "../../cv/CvViewer";
import { useAuth } from "../../lib/auth";
import { dateTime, fmt } from "../../lib/format";
import { percentile, poolStats } from "../../lib/stats";
import { Button, FormAlert, Panel, RangeBar, SkeletonText, StatusBadge, useToast } from "../../ui";

/** Reference range of a pool: the middle half, its median and each value's percentile. Null band below 4 values. */
export function poolOf(values: (number | null | undefined)[] | undefined) {
  const v = (values ?? []).filter((x): x is number => typeof x === "number");
  const s = poolStats(v);
  return { band: s ? ([s.p25, s.p75] as [number, number]) : null, median: s?.median ?? null, n: v.length,
           pct: (x: number | null | undefined) => (s && typeof x === "number" ? percentile(x, v) : undefined) };
}

/** Score bar against the pool, as used in every staff list. */
export function PoolScore({ value, pool, label, size = "sm" }: {
  value: number | null | undefined; pool: ReturnType<typeof poolOf>; label: string; size?: "sm" | "md";
}) {
  return <RangeBar mode="pool" label={label} value={value} band={pool.band} median={pool.median} percentile={pool.pct(value)} size={size} />;
}

export const ACTIVE_IV = ["scheduled", "confirmed", "reschedule_requested"];
export const STAGE_ACTIONS = [
  { status: "shortlisted", label: "Shortlist" },
  { status: "hold", label: "Put on hold" },
  { status: "hired", label: "Make offer" },
  { status: "rejected", label: "Decline" },
] as const;

/** Change an application's stage; the lists, the overview and the candidate page refresh from the cache. */
export function useStage(app: { application_id: number; job_id: number; candidate_id: number }) {
  return useApiMutation<{ status: string }, { application: Application }>("patch", `/applications/${app.application_id}`, [
    keys.applicants(app.job_id), keys.application(app.application_id), keys.candidate(app.candidate_id), ["analytics"], keys.recent(),
  ]);
}

export function useActiveInterview(applicationId: number | null) {
  const q = useApi<{ items: Interview[] }>(keys.interviews("all"), "/interviews?when=all", { enabled: applicationId !== null });
  return q.data?.items.find((i) => i.application_id === applicationId && ACTIVE_IV.includes(i.status)) ?? null;
}

export async function downloadReport(a: Application) {
  const { api } = await import("../../api/client");
  let rid = a.report_id;
  if (!rid) rid = (await api.post(`/applications/${a.application_id}/report`)).data.report.report_id;
  await download(`/reports/${rid}/pdf`, "report.pdf");
}

/** Stage buttons for managers; a recruiter sees the stage only. */
export function StageActions({ a, compact = false }: { a: Application; compact?: boolean }) {
  const { can } = useAuth();
  const toast = useToast();
  const stage = useStage(a);
  const [busy, setBusy] = useState("");
  if (!can("manager") || a.suitability_score === null || a.status === "withdrawn") return null;
  async function move(status: string, label: string) {
    setBusy(status);
    try { await stage.mutateAsync({ status }); toast(`${label}: done`); }
    catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Move to stage">
      {!compact && <span className="mr-1 text-sm text-ink-3">Move to</span>}
      {STAGE_ACTIONS.filter((s) => s.status !== a.status).map((s) => (
        <Button key={s.status} size={compact ? "sm" : undefined} variant={s.status === "rejected" ? "ghost" : "secondary"}
          busy={busy === s.status} disabled={!!busy} onClick={() => move(s.status, s.label)}>{s.label}</Button>
      ))}
    </div>
  );
}

/** The quick look opened from a list row: score, top criteria, and the next actions. */
export function ApplicantPanel({ id, name, onClose }: { id: number | null; name: string; onClose: () => void }) {
  const nav = useNavigate();
  const cv = useCvViewer();
  const q = useApi<{ application: Application }>(keys.application(id ?? 0), `/applications/${id}`, { enabled: id !== null });
  const a = q.data?.application;
  const iv = useActiveInterview(id);
  const [plan, setPlan] = useState(false);
  const ev = a?.evaluation;
  const scorePool = poolOf(a?.pool?.score);
  const top = [...(ev?.criteria ?? [])].sort((x, y) => (y.weight ?? 0) - (x.weight ?? 0)).slice(0, 3);
  const c = a?.candidate;

  return (
    <Panel open={id !== null} onClose={onClose} title={name} width={640}
      footer={a && <>
        <Button variant="ghost" icon="visibility" onClick={() => cv.open({ kind: "candidate", id: a.candidate_id }, c?.resume_filename || `${name} CV`)}>View CV</Button>
        {a.suitability_score !== null && a.status !== "withdrawn" && !iv && <Button icon="event" onClick={() => setPlan(true)}>Schedule interview</Button>}
        <Button variant="primary" onClick={() => nav(`/candidates/${a.candidate_id}?app=${a.application_id}`)}>Open full profile</Button>
      </>}>
      {!a ? (q.isError ? <FormAlert message="This application couldn't be loaded." /> : <SkeletonText lines={8} />) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ink-2">
            <StatusBadge status={a.status} />
            <span>{[c?.current_title, c?.years_experience != null && `${fmt(c.years_experience)} years`, c?.location].filter(Boolean).join(" · ")}</span>
          </div>
          {a.status === "failed" ? <FormAlert message={a.error || "This CV couldn't be read."} /> : a.suitability_score === null ? (
            <p className="text-base text-ink-2">The AI is still reading this CV{a.stage_note ? `: ${a.stage_note}` : "."}</p>
          ) : <>
            <section aria-label="Result" className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between text-sm text-ink-3">
                <span>Suitability for {a.job?.title ?? a.job_title}</span>
                <span>{scorePool.band ? `Pool of ${scorePool.n}, middle half shaded` : "Too few applicants for a range"}</span>
              </div>
              <PoolScore value={a.suitability_score} pool={scorePool} label="Score" size="md" />
              {ev?.recommendation?.verdict && <p className="text-base"><span className="font-medium">{ev.recommendation.verdict}.</span> <span className="text-ink-2">{ev.recommendation.action}</span></p>}
            </section>
            {top.length > 0 && (
              <section aria-label="Top criteria" className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-ink-3">Highest-weighted criteria</h3>
                {top.map((cr) => (
                  <div key={cr.name}>
                    <div className="flex items-baseline justify-between gap-3 text-base"><span className="truncate" title={cr.name}>{cr.name}</span>
                      <span className="num shrink-0 text-sm text-ink-3">weight {cr.weight}%</span></div>
                    <PoolScore value={cr.score} pool={poolOf(a.pool?.criteria[cr.name])} label={cr.name} />
                  </div>
                ))}
              </section>
            )}
            {ev?.summary && <p className="max-w-[65ch] text-base text-ink-2">{ev.summary}</p>}
            <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-base">
              <dt className="text-ink-3">Cost to ability</dt>
              <dd className="num">{fmt(a.cost_to_ability_ratio, 2)} BHD per point</dd>
              <dt className="text-ink-3">Salary used</dt>
              <dd className="num">{a.salary_used ? `${fmt(a.salary_used, 0)} BHD${a.salary_source === "market" ? " (market estimate)" : ""}` : "—"}</dd>
              {iv && <><dt className="text-ink-3">Interview</dt><dd className="num">{dateTime(iv.scheduled_at)}</dd></>}
            </dl>
            <StageActions a={a} compact />
          </>}
          <InterviewDialog open={plan} onClose={() => setPlan(false)} applicationId={a.application_id} candidateName={name} onDone={() => q.refetch()} />
        </div>
      )}
    </Panel>
  );
}
