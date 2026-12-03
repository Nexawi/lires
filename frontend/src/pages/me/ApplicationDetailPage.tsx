import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errMsg } from "../../api/client";
import { keys } from "../../api/keys";
import { queryClient, useApi, useApiMutation } from "../../api/query";
import type { CandidateApplication } from "../../api/types";
import { InterviewCard } from "../../components/InterviewCard";
import { StageTimeline } from "../../components/StageTimeline";
import { cls, date } from "../../lib/format";
import { Button, Dialog, ErrorState, Icon, PageHeader, PageSkeleton, RangeBar, Section, useToast } from "../../ui";
import { isScreening } from "./shared";

const IMPACT: Record<string, string> = { high: "bg-critical-soft text-critical", medium: "bg-flag-low-soft text-flag-low", low: "bg-surface-2 text-ink-2" };

export default function ApplicationDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const q = useApi<{ application: CandidateApplication }>(keys.me.application(id!), `/me/applications/${id}`,
    { refetchInterval: (d) => (d && isScreening(d.application) ? 4000 : false) });
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: keys.me.application(id!) }),
    queryClient.invalidateQueries({ queryKey: keys.me.applications() })]);
  const withdraw = useApiMutation<void, unknown>("post", `/me/applications/${id}/withdraw`, [keys.me.applications(), keys.me.application(id!)]);
  const reapply = useApiMutation<{ job_id: number }, unknown>("post", "/me/applications", [keys.me.applications(), keys.me.application(id!)]);

  if (q.isError) return <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data) return <PageSkeleton variant="detail" />;
  const a = q.data.application;
  const mark = a.job.threshold ?? 75;

  return (
    <>
      <Link to="/me/applications" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent">
        <Icon n="arrow_back" className="text-[16px]" />Applications</Link>
      <PageHeader title={a.job.title} summary={`${a.job.company_name ?? ""} · applied ${date(a.submitted_at)}`}
        actions={<>
          {a.can_withdraw && <Button icon="undo" onClick={() => setConfirmWithdraw(true)}>Withdraw</Button>}
          {a.can_reapply && <Button variant="primary" icon="send" busy={reapply.isPending}
            onClick={() => reapply.mutateAsync({ job_id: a.job.job_id }).then(() => toast("Application sent again"), (e) => toast(errMsg(e), "err"))}>Apply again</Button>}
        </>} />
      <div className="mb-8 rounded-panel border border-line bg-surface px-5 py-5"><StageTimeline app={a} /></div>

      {a.interviews.filter((i) => i.status !== "cancelled").map((iv) => (
        <div key={iv.interview_id} className="mb-8"><InterviewCard iv={iv} title={`Interview: ${a.job.title} at ${a.job.company_name}`} onChange={refresh} /></div>
      ))}

      {a.score === null ? (
        <div className="flex items-center gap-3 rounded-panel border border-line bg-surface px-5 py-4 text-base text-ink-2">
          <Icon n={a.status === "failed" ? "error" : "hourglass_top"} className={cls("text-[22px]", a.status === "failed" ? "text-flag-low" : "text-accent")} />
          {a.status === "failed" ? <span>We couldn't read your CV. <Link className="text-accent hover:underline" to="/me/profile">Upload a text-based PDF or Word file</Link> and apply again.</span>
            : <span>The AI is reading your CV against this job's criteria. This page updates by itself.</span>}
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Section title="Your result">
            <div className="rounded-panel border border-line bg-surface">
              <div className="border-b border-line px-5 py-4">
                <div className="mb-1 flex items-baseline justify-between text-sm text-ink-2"><span>Suitability for this job</span>{a.tier && <span>Grade {a.tier}</span>}</div>
                <RangeBar mode="threshold" label="Your score" value={a.score} threshold={mark} size="md" />
              </div>
              <ul className="divide-y divide-line">
                {a.criteria?.map((c) => (
                  <li key={c.name} className="px-5 py-3">
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-base"><span className="font-medium">{c.name}</span>
                      <span className="num text-sm text-ink-3">weight {Math.round(c.weight)}%</span></div>
                    <RangeBar mode="threshold" label={c.name} value={c.score} threshold={mark} />
                    {c.evidence && <p className="mt-1 text-sm text-ink-2">{c.evidence}</p>}
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-5 py-3 text-sm text-ink-3">The shaded part is the pass mark ({mark} and above). The score is advisory: people at {a.job.company_name} decide.</p>
            </div>
          </Section>
          <div className="flex flex-col gap-8">
            {a.summary && <Section title="Summary"><p className="text-base text-ink">{a.summary}</p></Section>}
            <Section title="Strengths">
              {a.strengths?.length ? <ul className="flex flex-col gap-2">{a.strengths.map((s) => <li key={s.title}><b className="font-medium">{s.title}.</b> <span className="text-ink-2">{s.detail}</span></li>)}</ul>
                : <p className="text-ink-2">None noted.</p>}
            </Section>
            <Section title="Gaps to work on" aside="Updating your CV can raise future scores">
              {a.gaps?.length ? <ul className="flex flex-col gap-2.5">{a.gaps.map((g) => (
                <li key={g.skill} className="flex items-start gap-2.5"><span className={cls("mt-0.5 rounded-[4px] px-1.5 text-sm font-medium capitalize", IMPACT[g.impact] ?? IMPACT.low)}>{g.impact}</span>
                  <span><b className="font-medium">{g.skill}.</b> <span className="text-ink-2">{g.detail}</span></span></li>))}</ul>
                : <p className="text-ink-2">No significant gaps found.</p>}
            </Section>
          </div>
        </div>
      )}

      <Dialog open={confirmWithdraw} onClose={() => setConfirmWithdraw(false)} title="Withdraw this application?"
        footer={<><Button onClick={() => setConfirmWithdraw(false)}>Keep it</Button>
          <Button variant="danger" busy={withdraw.isPending} onClick={() => withdraw.mutateAsync(undefined as unknown as void)
            .then(() => { toast("Application withdrawn"); setConfirmWithdraw(false); }, (e) => toast(errMsg(e), "err"))}>Withdraw</Button></>}>
        Your application for {a.job.title} will be withdrawn and any scheduled interview cancelled. You can apply again later.
      </Dialog>
    </>
  );
}
