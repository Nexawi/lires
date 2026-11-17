import { KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, errMsg } from "../api/client";
import type { Criterion, Job } from "../api/types";
import { PageHeader } from "../components/Shell";
import { Empty, ErrorBox, Icon, Loading, SectionTitle, Spinner, useToast } from "../components/ui";
import { useBatch } from "../lib/batch";
import { cls, EDU_LABEL, fmt } from "../lib/format";

const TYPES = [
  { v: "skills", label: "Skills match", icon: "code" }, { v: "experience", label: "Experience", icon: "work_history" },
  { v: "education", label: "Education", icon: "school" }, { v: "soft", label: "Soft skills", icon: "groups" },
];
const COLORS = ["bg-primary-container", "bg-secondary-container", "bg-tertiary-container", "bg-primary/60", "bg-secondary/60", "bg-tertiary/60", "bg-outline"];

export default function RubricsPage() {
  const { jobId } = useParams();
  const { jobs, job: active, setJobId, reload } = useBatch();
  const toast = useToast();
  const nav = useNavigate();
  const job: Job | undefined = jobs.find((j) => j.job_id === Number(jobId)) || active || undefined;
  const [crit, setCrit] = useState<Criterion[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [kwDraft, setKwDraft] = useState<Record<number, string>>({});

  useEffect(() => { if (job) { setCrit(job.criteria.map((c) => ({ ...c, keywords: [...(c.keywords || [])] }))); setDirty(false); setError(""); } }, [job?.job_id, job?.criteria]);

  const total = useMemo(() => crit.reduce((s, c) => s + Number(c.weight || 0), 0), [crit]);
  const ok = Math.abs(total - 100) <= 0.5;
  const locked = !!job?.rubric_locked;

  if (!jobs.length) return <Loading />;
  if (!job) return <div className="p-gutter"><Empty title="No job postings yet" /></div>;

  const upd = (i: number, patch: Partial<Criterion>) => { setCrit((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c))); setDirty(true); };
  const addKw = (i: number) => {
    const raw = (kwDraft[i] || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!raw.length) return;
    upd(i, { keywords: Array.from(new Set([...(crit[i].keywords || []), ...raw])) });
    setKwDraft((d) => ({ ...d, [i]: "" }));
  };
  const normalize = () => {
    if (!total) return;
    const scaled = crit.map((c) => ({ ...c, weight: Math.round((Number(c.weight) / total) * 100) }));
    const diff = 100 - scaled.reduce((s, c) => s + c.weight, 0);
    scaled[0].weight += diff;
    setCrit(scaled); setDirty(true);
  };

  async function save(rescore = false) {
    setBusy(rescore ? "rescore" : "save"); setError("");
    try {
      await api.put(`/jobs/${job!.job_id}`, { criteria: crit });
      if (rescore) { const r = await api.post(`/jobs/${job!.job_id}/rescore`); toast(`Rubric saved — ${r.data.queued} candidates queued for re-scoring.`, "info"); }
      else toast("Rubric saved");
      setDirty(false); await reload();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }

  async function toggleLock() {
    setBusy("lock");
    try { await api.post(`/jobs/${job!.job_id}/lock`, { locked: !locked }); toast(locked ? "Rubric unlocked for editing" : "Rubric locked — all candidates are scored on identical criteria"); await reload(); }
    catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  async function suggest() {
    setBusy("suggest");
    try {
      const r = await api.post("/jobs/suggest-criteria", { text: `${job!.title}\n${job!.description}\n${job!.requirements}` });
      setCrit(r.data.criteria); setDirty(true);
      toast(`Suggested rubric from ${r.data.detected.length} detected skills — review before saving.`, "info");
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader
        eyebrow={<><span className="uppercase tracking-wider text-primary bg-primary-container/20 px-space-xs py-0.5 rounded">{job.code}</span>
          <span>Domain rule: every job opening has a rubric so candidates are evaluated consistently</span></>}
        title="Rubrics & Job Setup"
        chips={<select className="select h-8 w-auto text-body-sm" value={job.job_id} onChange={(e) => { setJobId(Number(e.target.value)); nav(`/rubrics/${e.target.value}`); }}>
          {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title} ({j.code})</option>)}</select>}
        actions={<>
          <button className="btn-secondary" onClick={toggleLock} disabled={!!busy}>{busy === "lock" ? <Spinner /> : <Icon n={locked ? "lock_open" : "lock"} />}{locked ? "Unlock rubric" : "Lock rubric"}</button>
          <button className="btn-secondary" onClick={suggest} disabled={locked || !!busy}>{busy === "suggest" ? <Spinner /> : <Icon n="auto_awesome" className="text-primary" />}Suggest from description</button>
          <button className="btn-secondary" onClick={() => save(false)} disabled={locked || !ok || !dirty || !!busy}>{busy === "save" ? <Spinner /> : <Icon n="save" />}Save</button>
          <button className="btn-primary" onClick={() => save(true)} disabled={locked || !ok || !!busy}>{busy === "rescore" ? <Spinner className="text-white" /> : <Icon n="sync" />}Save & re-score batch</button>
        </>} />

      {error && <ErrorBox msg={error} />}
      {locked && <div className="flex items-center gap-space-sm p-space-md rounded-lg bg-surface-container font-mono text-label-md text-on-surface-variant">
        <Icon n="verified" className="text-secondary" /> This rubric is locked. Unlock it to edit; changing weights after evaluation requires re-scoring the batch.</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
        <div className="xl:col-span-8 flex flex-col gap-space-md">
          {crit.map((c, i) => (
            <div key={i} className="bg-[#111827] rounded-2xl p-space-lg border border-white/[0.08] flex flex-col gap-space-md">
              <div className="flex items-center gap-space-sm">
                <span className={cls("w-3 h-3 rounded-sm", COLORS[i % COLORS.length])} />
                <input className="input text-headline-sm font-semibold flex-1" value={c.name} disabled={locked} onChange={(e) => upd(i, { name: e.target.value })} />
                <select className="select w-44" value={c.type || "skills"} disabled={locked} onChange={(e) => upd(i, { type: e.target.value })}>
                  {TYPES.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
                </select>
                <button className="btn-icon hover:text-error" disabled={locked || crit.length <= 1} title="Remove criterion"
                  onClick={() => { setCrit((cs) => cs.filter((_, k) => k !== i)); setDirty(true); }}><Icon n="delete" className="text-base" /></button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-space-md items-center">
                <div className="md:col-span-8 flex items-center gap-space-sm">
                  <span className="label w-14">Weight</span>
                  <input type="range" min={0} max={60} value={c.weight} disabled={locked} onChange={(e) => upd(i, { weight: Number(e.target.value) })} className="flex-1" />
                </div>
                <div className="md:col-span-4 flex items-center gap-space-xs justify-end">
                  <input type="number" className="input w-20 text-right font-mono" value={c.weight} disabled={locked} onChange={(e) => upd(i, { weight: Number(e.target.value) })} />
                  <span className="font-mono text-label-md text-outline">%</span>
                </div>
              </div>
              <div className="flex flex-col gap-space-xs">
                <span className="label">Key signals / keywords (semantic synonyms are expanded automatically)</span>
                <div className="flex flex-wrap gap-1 items-center">
                  {c.keywords.map((k) => (
                    <span key={k} className="chip-indigo">{k}
                      {!locked && <button onClick={() => upd(i, { keywords: c.keywords.filter((x) => x !== k) })}><Icon n="close" className="text-xs" /></button>}</span>
                  ))}
                  {!locked && <input className="bg-transparent outline-none text-body-sm min-w-[200px] flex-1 px-1" placeholder="Add keyword and press Enter (comma separated ok)"
                    value={kwDraft[i] || ""} onChange={(e) => setKwDraft((d) => ({ ...d, [i]: e.target.value }))}
                    onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); addKw(i); } }} onBlur={() => addKw(i)} />}
                  {!c.keywords.length && locked && <span className="font-mono text-label-sm text-outline">Scored from {c.type || "skills"} evidence</span>}
                </div>
              </div>
              <textarea className="textarea text-body-sm" rows={2} disabled={locked} placeholder="Guidance for the LLM evaluator (what good evidence looks like)…"
                value={c.description || ""} onChange={(e) => upd(i, { description: e.target.value })} />
            </div>
          ))}
          {!locked && <button className="btn-outline self-start" onClick={() => { setCrit((cs) => [...cs, { name: `Criterion ${cs.length + 1}`, weight: 0, type: "skills", keywords: [], description: "" }]); setDirty(true); }}>
            <Icon n="add" />Add criterion</button>}
        </div>

        <div className="xl:col-span-4 flex flex-col gap-space-md xl:sticky xl:top-[148px]">
          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="donut_small" title="Weight Allocation" right={<span className={cls("font-mono text-label-lg font-bold", ok ? "text-secondary" : "text-error")}>{fmt(total)}% / 100%</span>} />
            <div className="flex h-3 rounded-full overflow-hidden bg-surface-container-lowest">
              {crit.map((c, i) => <div key={i} className={COLORS[i % COLORS.length]} style={{ width: `${(Number(c.weight) / Math.max(total, 100)) * 100}%` }} title={c.name} />)}
            </div>
            <div className="flex flex-col gap-1">
              {crit.map((c, i) => (
                <div key={i} className="flex items-center justify-between font-mono text-label-sm">
                  <span className="flex items-center gap-1.5 text-on-surface-variant truncate"><span className={cls("w-2 h-2 rounded-sm", COLORS[i % COLORS.length])} />{c.name}</span>
                  <span className="text-on-surface">{c.weight}%</span>
                </div>
              ))}
            </div>
            {!ok && <div className="flex items-center justify-between gap-space-sm p-space-sm rounded-lg bg-error-container/20 text-error font-mono text-label-sm">
              Weights must total 100% <button className="btn-ghost text-error" onClick={normalize} disabled={locked}>Normalize</button></div>}
          </div>
          <div className="card flex flex-col gap-space-sm">
            <SectionTitle icon="calculate" tone="text-tertiary" title="How the score is computed" />
            <code className="font-mono text-label-md text-tertiary bg-surface-container-lowest p-space-sm rounded">Suitability = Σ (criterion score × weight) ÷ Σ weight</code>
            <code className="font-mono text-label-md text-tertiary bg-surface-container-lowest p-space-sm rounded">Cost-to-Ability = Expected salary (BHD) ÷ Suitability</code>
            <p className="text-body-sm text-on-surface-variant">The LLM proposes a 0–100 score with evidence per criterion; the backend applies these weights so every candidate in the batch is scored identically. Scores ≥ {job.threshold} are recommended.</p>
          </div>
          <div className="card flex flex-col gap-1 font-mono text-label-sm text-on-surface-variant">
            <span className="label mb-1">Job constraints</span>
            <span>Minimum experience: <span className="text-on-surface">{fmt(job.min_experience)} years</span></span>
            <span>Minimum education: <span className="text-on-surface">{EDU_LABEL[job.education_level || "bachelor"]}</span></span>
            <span>Threshold: <span className="text-on-surface">{job.threshold}</span> · Applicants: <span className="text-on-surface">{job.applicant_count}</span></span>
            <button className="btn-ghost self-start mt-1" onClick={() => nav("/jobs")}>Edit job details <Icon n="arrow_forward" className="text-xs" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
