import { KeyboardEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient } from "../api/query";
import type { Criterion, Job } from "../api/types";
import { useBatch } from "../lib/batch";
import { cls, EDU_LABEL, fmt } from "../lib/format";
import { Button, EmptyState, FormAlert, IconButton, Input, PageHeader, PageSkeleton, RangeBar, Section, Select, Textarea, useToast } from "../ui";

const TYPES = [{ v: "skills", label: "Skills" }, { v: "experience", label: "Experience" }, { v: "education", label: "Education" }, { v: "soft", label: "Soft skills" }];

export default function RubricsPage() {
  const { jobId } = useParams();
  const { jobs, job: active, loaded, setJobId, reload } = useBatch();
  const toast = useToast();
  const nav = useNavigate();
  const job: Job | undefined = jobs.find((j) => j.job_id === Number(jobId)) || active || undefined;
  const [crit, setCrit] = useState<Criterion[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [kwDraft, setKwDraft] = useState<Record<number, string>>({});

  useEffect(() => { if (job) { setCrit(job.criteria.map((c) => ({ ...c, keywords: [...(c.keywords || [])] }))); setDirty(false); setError(""); } }, [job?.job_id, job?.criteria]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => Math.round(crit.reduce((s, c) => s + Number(c.weight || 0), 0) * 10) / 10, [crit]);
  const ok = Math.abs(total - 100) <= 0.5;
  const locked = !!job?.rubric_locked;

  if (!loaded) return <PageSkeleton variant="form" />;
  if (!job) return <><PageHeader title="Rubrics" /><EmptyState icon="rule" title="No jobs yet" action={<Link to="/jobs" className="text-accent hover:underline">Create a job</Link>} /></>;

  const upd = (i: number, patch: Partial<Criterion>) => { setCrit((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c))); setDirty(true); };
  const addKw = (i: number) => {
    const raw = (kwDraft[i] || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!raw.length) return;
    upd(i, { keywords: Array.from(new Set([...(crit[i].keywords || []), ...raw])) });
    setKwDraft((d) => ({ ...d, [i]: "" }));
  };
  const balance = () => {
    if (!total) return;
    const scaled = crit.map((c) => ({ ...c, weight: Math.round((Number(c.weight) / total) * 100) }));
    scaled[0].weight += 100 - scaled.reduce((s, c) => s + c.weight, 0);
    setCrit(scaled); setDirty(true);
  };
  async function run(kind: string, fn: () => Promise<void>) {
    setBusy(kind); setError("");
    try { await fn(); } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  const save = (rescore: boolean) => run(rescore ? "rescore" : "save", async () => {
    await api.put(`/jobs/${job.job_id}`, { criteria: crit });
    if (rescore) {
      const r = await api.post(`/jobs/${job.job_id}/rescore`);
      toast(`Rubric saved. ${r.data.queued} applicants are being re-scored.`, "info");
      queryClient.invalidateQueries({ queryKey: keys.applicants(job.job_id) });
    } else toast("Rubric saved");
    setDirty(false); await reload();
  });
  const toggleLock = () => run("lock", async () => {
    await api.post(`/jobs/${job.job_id}/lock`, { locked: !locked });
    toast(locked ? "Rubric unlocked for editing" : "Rubric locked. Every applicant is scored on the same criteria.");
    await reload();
  });
  const suggest = () => run("suggest", async () => {
    const r = await api.post("/jobs/suggest-criteria", { text: `${job.title}\n${job.description}\n${job.requirements}` });
    setCrit(r.data.criteria); setDirty(true);
    toast(`Suggested from ${r.data.detected.length} skills found in the description. Review before saving.`, "info");
  });

  return (
    <>
      <PageHeader title="Rubric" summary={<>How applicants for <span className="text-ink">{job.title}</span> are scored. The same weights apply to everyone.</>}
        actions={<>
          <Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={job.job_id} onChange={(e) => { setJobId(Number(e.target.value)); nav(`/rubrics/${e.target.value}`); }}>
            {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}
          </Select>
          <Button variant="ghost" icon={locked ? "lock_open" : "lock"} busy={busy === "lock"} onClick={toggleLock}>{locked ? "Unlock" : "Lock"}</Button>
        </>} />
      {locked && <p className="mb-6 text-base text-ink-2">This rubric is locked. Unlock it to edit; changing weights after scoring means re-scoring the applicants.</p>}
      {error && <div className="mb-6"><FormAlert message={error} /></div>}

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-md font-semibold">Criteria</h2>
            {!locked && <Button size="sm" variant="ghost" icon="auto_awesome" busy={busy === "suggest"} onClick={suggest}>Suggest from the job description</Button>}
          </div>
          <ul className="flex flex-col divide-y divide-line rounded-panel border border-line bg-surface">
            {crit.map((c, i) => (
              <li key={i} className="flex flex-col gap-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <Input aria-label={`Criterion ${i + 1} name`} className="flex-1 font-medium" value={c.name} disabled={locked} onChange={(e) => upd(i, { name: e.target.value })} />
                  <Select aria-label={`${c.name} type`} className="w-36" value={c.type || "skills"} disabled={locked} onChange={(e) => upd(i, { type: e.target.value })}>
                    {TYPES.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}</Select>
                  <IconButton icon="delete" label={`Remove ${c.name}`} disabled={locked || crit.length <= 1}
                    onClick={() => { setCrit((cs) => cs.filter((_, k) => k !== i)); setDirty(true); }} />
                </div>
                <div className="flex items-center gap-4">
                  <span className="w-14 text-sm text-ink-3">Weight</span>
                  <input type="range" min={0} max={60} value={c.weight} disabled={locked} aria-label={`${c.name} weight slider`}
                    onChange={(e) => upd(i, { weight: Number(e.target.value) })} className="flex-1 accent-[rgb(var(--accent))]" />
                  <Input type="number" min={0} max={100} aria-label={`${c.name} weight`} className="num w-20 text-right" value={c.weight} disabled={locked}
                    onChange={(e) => upd(i, { weight: Number(e.target.value) })} />
                  <span className="text-sm text-ink-3">%</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-sm text-ink-3">Signals</span>
                  {c.keywords.map((k) => (
                    <span key={k} className="inline-flex h-6 items-center gap-1 rounded-[4px] bg-surface-2 pl-2 pr-1 text-sm">{k}
                      {!locked && <button type="button" aria-label={`Remove ${k}`} className="text-ink-3 hover:text-critical" onClick={() => upd(i, { keywords: c.keywords.filter((x) => x !== k) })}>×</button>}</span>
                  ))}
                  {!locked && <input aria-label={`Add signals to ${c.name}`} className="min-w-[180px] flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-ink-3"
                    placeholder="Add, then Enter (comma-separated works)" value={kwDraft[i] || ""} onChange={(e) => setKwDraft((d) => ({ ...d, [i]: e.target.value }))}
                    onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); addKw(i); } }} onBlur={() => addKw(i)} />}
                  {!c.keywords.length && locked && <span className="text-sm text-ink-3">Scored from {c.type || "skills"} evidence</span>}
                </div>
                <Textarea aria-label={`${c.name} description`} rows={2} disabled={locked} placeholder="What good evidence for this criterion looks like (helps the AI score it)"
                  value={c.description || ""} onChange={(e) => upd(i, { description: e.target.value })} />
              </li>
            ))}
          </ul>
          {!locked && <Button className="self-start" icon="add" onClick={() => { setCrit((cs) => [...cs, { name: `Criterion ${cs.length + 1}`, weight: 0, type: "skills", keywords: [], description: "" }]); setDirty(true); }}>Add criterion</Button>}
        </div>

        <div className="flex flex-col gap-8 xl:sticky xl:top-7 xl:self-start">
          <Section title="Weights">
            <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-5">
              <p className={cls("num text-lg font-semibold", ok ? "text-ink" : "text-critical")} aria-live="polite">Total {fmt(total)} / 100</p>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-track" aria-hidden>
                {crit.map((c, i) => <div key={i} className="border-r-2 border-surface bg-accent last:border-0" style={{ width: `${(Number(c.weight) / Math.max(total, 100)) * 100}%`, opacity: 1 - (i % 3) * 0.25 }} />)}
              </div>
              {!ok && <div className="flex items-center justify-between gap-3 text-sm text-ink-2">Weights must add up to 100.
                <Button size="sm" variant="ghost" disabled={locked || !total} onClick={balance}>Scale to 100</Button></div>}
              <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                <Button busy={busy === "save"} disabled={locked || !ok || !dirty || !!busy} onClick={() => save(false)}>Save</Button>
                <Button variant="primary" busy={busy === "rescore"} disabled={locked || !ok || !!busy} onClick={() => save(true)}>Save and re-score</Button>
              </div>
            </div>
          </Section>
          <Section title="Pass mark" aside={<Link to="/jobs" className="text-accent hover:underline">Change in Jobs</Link>}>
            <div className="rounded-panel border border-line bg-surface p-5">
              <RangeBar mode="threshold" label="Pass mark" value={job.threshold} threshold={job.threshold} hideValue />
              <p className="mt-3 text-sm text-ink-2">Applicants scoring <span className="num">{job.threshold}</span> or more are recommended. Minimum {fmt(job.min_experience)} years, {EDU_LABEL[job.education_level || "bachelor"]}.</p>
            </div>
          </Section>
          <Section title="How the score is worked out">
            <p className="text-sm text-ink-2">Each criterion gets 0–100 from the evidence in the CV. Suitability is the weighted average. Cost to ability is the expected salary divided by suitability.</p>
          </Section>
        </div>
      </div>
    </>
  );
}
