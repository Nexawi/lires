import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errMsg } from "../../api/client";
import type { CandidateApplication } from "../../api/types";
import { InterviewCard } from "../../components/InterviewCard";
import { StageTimeline } from "../../components/StageTimeline";
import { ErrorBox, Icon, Loading, ScoreBar, ScoreText, SectionTitle, useToast } from "../../components/ui";
import { cls, date, fmt, scoreTone } from "../../lib/format";

const IMPACT = { high: "chip-crimson", medium: "chip-amber", low: "chip-neutral" } as const;

export default function ApplicationDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const nav = useNavigate();
  const [a, setA] = useState<CandidateApplication | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => api.get(`/me/applications/${id}`).then((r) => setA(r.data.application)).catch((e) => setError(errMsg(e))), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {  // poll while the AI is screening
    if (!a || !["received", "processing"].includes(a.status)) return;
    const t = setTimeout(load, 4000);
    return () => clearTimeout(t);
  }, [a, load]);

  if (error) return <ErrorBox msg={error} />;
  if (!a) return <Loading />;

  async function withdraw() {
    if (!confirm(`Withdraw your application for ${a!.job.title}? Any scheduled interview will be cancelled.`)) return;
    try { await api.post(`/me/applications/${a!.application_id}/withdraw`); toast("Application withdrawn"); load(); }
    catch (e) { toast(errMsg(e), "err"); }
  }
  async function reapply() {
    try { await api.post("/me/applications", { job_id: a!.job.job_id }); toast("Application re-submitted"); load(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  const tone = scoreTone(a.score);
  return (
    <div className="flex flex-col gap-space-md">
      <button className="btn-ghost self-start" onClick={() => nav("/me/applications")}><Icon n="arrow_back" className="text-sm" />My applications</button>
      <div className="card flex flex-col gap-space-md">
        <div className="flex items-start justify-between gap-space-sm flex-wrap">
          <div>
            <span className="label">{a.job.company_name} · {a.job.code}</span>
            <h1 className="text-headline-lg">{a.job.title}</h1>
            <p className="font-mono text-label-md text-on-surface-variant">Applied {date(a.submitted_at)} · CV version {a.cv_version ?? "—"}</p>
          </div>
          <div className="flex gap-space-sm">
            {a.can_withdraw && <button className="btn-outline" onClick={withdraw}><Icon n="undo" className="text-base" />Withdraw</button>}
            {a.can_reapply && <button className="btn-primary" onClick={reapply}><Icon n="send" className="text-base" />Apply again</button>}
          </div>
        </div>
        <StageTimeline app={a} />
      </div>

      {a.interviews.filter((i) => i.status !== "cancelled").map((iv) =>
        <InterviewCard key={iv.interview_id} iv={iv} title={`Interview — ${a.job.title} at ${a.job.company_name}`} onChange={load} />)}

      {a.score === null ? (
        <div className="card flex items-center gap-space-sm text-on-surface-variant">
          <Icon n="neurology" className="text-primary animate-pulse" />
          {a.status === "failed" ? <>We couldn't read your CV. <Link className="text-primary" to="/me/profile">Upload a text-based PDF or DOCX</Link> and apply again.</>
            : "The AI is screening your CV against this job's criteria. This page updates automatically."}
        </div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-space-md">
          <div className="card flex flex-col items-center justify-center gap-space-xs text-center">
            <span className="label">Your AI suitability score</span>
            <ScoreText v={a.score} className="text-[56px] leading-none" />
            <span className={cls("font-mono text-label-md", tone.text)}>{a.tier || tone.label}</span>
            <p className="text-body-sm text-on-surface-variant mt-space-sm">How well your CV matches this job's weighted criteria. It's advisory: people at {a.job.company_name} make the decisions.</p>
          </div>
          <div className="card lg:col-span-2 flex flex-col gap-space-md">
            <SectionTitle icon="checklist" title="Score breakdown" sub="Each criterion and its weight in this job's rubric" />
            {a.criteria?.map((c) => (
              <div key={c.name} className="flex flex-col gap-1">
                <div className="flex justify-between text-body-sm"><span>{c.name} <span className="font-mono text-label-sm text-outline">({fmt(c.weight, 0)}%)</span></span><ScoreText v={c.score} /></div>
                <ScoreBar value={c.score} />
                {c.evidence && <p className="text-body-sm text-on-surface-variant">{c.evidence}</p>}
              </div>
            ))}
          </div>
          {a.summary && <div className="card lg:col-span-3"><SectionTitle icon="summarize" title="Summary" /><p className="mt-space-sm text-body-md">{a.summary}</p></div>}
          <div className="card flex flex-col gap-space-sm lg:col-span-1">
            <SectionTitle icon="thumb_up" tone="text-secondary" title="Strengths" />
            {a.strengths?.length ? a.strengths.map((s) => <div key={s.title}><b className="text-body-sm">{s.title}</b><p className="text-body-sm text-on-surface-variant">{s.detail}</p></div>) : <p className="text-body-sm text-on-surface-variant">—</p>}
          </div>
          <div className="card flex flex-col gap-space-sm lg:col-span-2">
            <SectionTitle icon="trending_up" tone="text-tertiary" title="Gaps to work on" sub="Improving these and updating your CV can raise future scores" />
            {a.gaps?.length ? a.gaps.map((g) => (
              <div key={g.skill} className="flex gap-space-sm items-start"><span className={IMPACT[g.impact] || "chip-neutral"}>{g.impact}</span>
                <div><b className="text-body-sm">{g.skill}</b><p className="text-body-sm text-on-surface-variant">{g.detail}</p></div></div>
            )) : <p className="text-body-sm text-on-surface-variant">No significant gaps found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
