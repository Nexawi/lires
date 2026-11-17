import { DragEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import type { Application } from "../api/types";
import { PageHeader } from "../components/Shell";
import { ErrorBox, Icon, ScoreText, SectionTitle, Spinner, useToast } from "../components/ui";
import { useBatch } from "../lib/batch";
import { cls, dateTime, fmt, STATUS } from "../lib/format";

const STAGES = ["Queued", "Extracting resume text", "LLM semantic parsing", "Scoring against rubric", "Market benchmarking", "Completed"];
const MAX_FILES = 50, MAX_MB = 10;

interface Row { application_id: number; status: string; stage_note?: string; suitability_score?: number | null; candidate_name: string;
  candidate_id: number; error?: string; cost_to_ability_ratio?: number | null; engine?: string; processing_ms?: number; file?: string }

export default function UploadPage() {
  const { jobs, job, setJobId, reload } = useBatch();
  const toast = useToast();
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [rejected, setRejected] = useState<{ file: string; reason: string }[]>([]);
  const [recent, setRecent] = useState<Application[]>([]);
  const [error, setError] = useState("");

  const loadRecent = () => api.get("/applications/recent").then((r) => setRecent(r.data.items)).catch(() => {});
  useEffect(() => { loadRecent(); }, []);
  // never upload into a closed requisition: if the active batch is closed, switch to the busiest open one
  const openJobs = jobs.filter((j) => j.status !== "closed");
  useEffect(() => {
    if (job && job.status === "closed" && openJobs.length) setJobId(openJobs[0].job_id);
  }, [job?.job_id, openJobs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pollTick, setPollTick] = useState(0);

  // poll the pipeline while anything is in flight
  useEffect(() => {
    const pending = rows.filter((r) => ["received", "processing"].includes(r.status));
    if (!pending.length) return;
    const t = setTimeout(async () => {
      let r;
      try { r = await api.get(`/applications/poll?ids=${rows.map((x) => x.application_id).join(",")}`); }
      catch { setPollTick((n) => n + 1); return; }  // transient network error → keep polling
      const byId = new Map<number, Row>(r.data.items.map((x: Row) => [x.application_id, x]));
      setRows((rs) => rs.map((x) => ({ ...x, ...(byId.get(x.application_id) || {}) })));
      if (r.data.items.every((x: Row) => !["received", "processing"].includes(x.status))) {
        toast("Batch evaluation complete — leaderboard re-ranked."); reload(); loadRecent();
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [rows, pollTick]); // eslint-disable-line react-hooks/exhaustive-deps

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const bad: { file: string; reason: string }[] = [];
    const good = incoming.filter((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase();
      if (!["pdf", "docx"].includes(ext || "")) { bad.push({ file: f.name, reason: "Only PDF and DOCX are supported" }); return false; }
      if (f.size > MAX_MB * 1024 * 1024) { bad.push({ file: f.name, reason: `Larger than ${MAX_MB} MB` }); return false; }
      return true;
    });
    setRejected(bad);
    setFiles((fs) => {
      const merged = [...fs, ...good.filter((g) => !fs.some((f) => f.name === g.name && f.size === g.size))];
      if (merged.length > MAX_FILES) { setError(`Batch limit is ${MAX_FILES} files (FR-01). Extra files were dropped.`); }
      return merged.slice(0, MAX_FILES);
    });
  }

  async function upload() {
    if (!job || !files.length) return;
    setError(""); setProgress(0);
    const fd = new FormData();
    fd.append("job_id", String(job.job_id));
    files.forEach((f) => fd.append("files", f));
    try {
      const r = await api.post("/applications/upload", fd, { onUploadProgress: (e) => setProgress(Math.round((100 * e.loaded) / (e.total || 1))) });
      const created: Application[] = r.data.created;
      setRows((rs) => [...created.map((a, i) => ({ application_id: a.application_id, status: a.status, stage_note: a.stage_note,
        candidate_name: a.candidate?.name || files[i]?.name, candidate_id: a.candidate_id, file: a.candidate?.resume_filename })), ...rs]);
      setRejected((x) => [...x, ...r.data.rejected]);
      toast(`${created.length} resume(s) accepted — LLM pipeline started.`, "info");
      setFiles([]);
    } catch (e) { setError(errMsg(e)); } finally { setProgress(null); }
  }

  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); };
  const inFlight = rows.filter((r) => ["received", "processing"].includes(r.status)).length;
  const done = rows.filter((r) => r.status === "evaluated" || STATUS[r.status] && !["received", "processing", "failed"].includes(r.status)).length;

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">FR-01 · FR-02 · UC-01 — batch upload up to 50 PDF/DOCX files</span>}
        title="Resume Upload & Processing"
        chips={inFlight > 0 && <span className="pill bg-primary-container/20 text-primary"><Spinner className="text-sm" />{inFlight} in pipeline</span>}
        actions={<>
          <select className="select w-auto" value={job?.status === "closed" ? "" : job?.job_id || ""} onChange={(e) => setJobId(Number(e.target.value))}>
            {job?.status === "closed" && <option value="">Select an open requisition…</option>}
            {openJobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title} ({j.code})</option>)}
          </select>
          <button className="btn-secondary" onClick={() => nav("/leaderboard")}><Icon n="leaderboard" />Open leaderboard</button>
        </>} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
        <div className="xl:col-span-7 flex flex-col gap-space-md">
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
            onClick={() => input.current?.click()}
            className={cls("rounded-2xl border-2 border-dashed p-space-xl flex flex-col items-center justify-center gap-space-sm cursor-pointer transition-colors text-center min-h-[240px]",
              drag ? "border-primary-container bg-primary-container/10" : "border-white/10 bg-surface-container-low hover:bg-surface-container")}>
            <div className="w-14 h-14 rounded-2xl bg-primary-container/20 flex items-center justify-center"><Icon n="cloud_upload" className="text-3xl text-primary" /></div>
            <p className="text-headline-sm">Drop resumes here or click to browse</p>
            <p className="font-mono text-label-sm text-on-surface-variant">PDF · DOCX · up to {MAX_FILES} files · {MAX_MB} MB each · text-based documents</p>
            <p className="font-mono text-label-sm text-outline">Evaluating against <span className="text-primary">{job?.title}</span> rubric ({job?.criteria.length} criteria)</p>
            <input ref={input} type="file" multiple accept=".pdf,.docx" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
          </div>

          {error && <ErrorBox msg={error} />}
          {rejected.length > 0 && (
            <div className="card-tight flex flex-col gap-1">
              <span className="label text-error">Rejected files</span>
              {rejected.map((r, i) => <div key={i} className="flex justify-between font-mono text-label-sm"><span className="text-on-surface truncate">{r.file}</span><span className="text-error">{r.reason}</span></div>)}
            </div>
          )}

          {files.length > 0 && (
            <div className="card flex flex-col gap-space-sm">
              <SectionTitle icon="description" title={`${files.length} file(s) staged`} right={<button className="btn-ghost" onClick={() => setFiles([])}>Clear</button>} />
              <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
                {files.map((f, i) => (
                  <div key={i} className="flex items-center justify-between p-space-xs rounded bg-surface-container-lowest">
                    <span className="flex items-center gap-2 min-w-0"><span className={f.name.endsWith(".pdf") ? "chip-indigo" : "chip-amber"}>{f.name.split(".").pop()?.toUpperCase()}</span>
                      <span className="text-body-sm truncate">{f.name}</span></span>
                    <span className="flex items-center gap-2 font-mono text-label-sm text-outline">{(f.size / 1024).toFixed(0)} KB
                      <button onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))}><Icon n="close" className="text-sm hover:text-error" /></button></span>
                  </div>
                ))}
              </div>
              {progress !== null && <div className="bar-track"><div className="h-1.5 bg-primary rounded-full" style={{ width: `${progress}%` }} /></div>}
              <button className="btn-primary self-end" onClick={upload} disabled={progress !== null || !job || job.status === "closed"}>
                {progress !== null ? <><Spinner className="text-white" />Uploading {progress}%</> : <><Icon n="rocket_launch" />Upload & evaluate {files.length} resume(s)</>}
              </button>
            </div>
          )}

          {rows.length > 0 && (
            <div className="card flex flex-col gap-space-md">
              <SectionTitle icon="account_tree" title="Live Processing Queue" sub={`${done} completed · ${inFlight} in progress · ${rows.filter((r) => r.status === "failed").length} failed`} />
              <div className="flex flex-col gap-space-xs">
                {rows.map((r) => {
                  const stageIdx = r.status === "failed" ? -1 : ["received", "processing"].includes(r.status) ? Math.max(0, STAGES.indexOf(r.stage_note || "Queued")) : STAGES.length - 1;
                  return (
                    <div key={r.application_id} className="p-space-sm rounded-lg bg-surface-container flex flex-col gap-space-xs">
                      <div className="flex items-center justify-between gap-space-sm">
                        <div className="flex items-center gap-space-sm min-w-0">
                          {r.status === "failed" ? <Icon n="error" className="text-error" /> : stageIdx === STAGES.length - 1 ? <Icon n="check_circle" className="text-secondary" fill /> : <Spinner />}
                          <span className="text-body-md font-semibold truncate">{r.candidate_name}</span>
                          <span className="font-mono text-label-sm text-outline">{r.stage_note}</span>
                        </div>
                        <div className="flex items-center gap-space-sm">
                          {r.suitability_score != null && <><ScoreText v={r.suitability_score} /><span className="font-mono text-label-sm text-outline">{fmt(r.cost_to_ability_ratio, 2)} BHD/pt</span></>}
                          {r.processing_ms != null && r.status !== "processing" && <span className="font-mono text-label-sm text-outline">{(r.processing_ms / 1000).toFixed(1)}s</span>}
                          {r.status !== "processing" && r.status !== "received" && <button className="btn-icon" onClick={() => nav(`/candidates/${r.candidate_id}`)} title="Review parsed profile"><Icon n="fact_check" className="text-base" /></button>}
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {STAGES.map((s, i) => <div key={s} title={s} className={cls("h-1 rounded-full", r.status === "failed" ? "bg-error/60" : i <= stageIdx ? (i === STAGES.length - 1 ? "bg-secondary" : "bg-primary") : "bg-surface-container-highest")} />)}
                      </div>
                      {r.error && <span className="font-mono text-label-sm text-error">{r.error}</span>}
                      {r.engine && <span className="font-mono text-label-sm text-outline">Engine: {r.engine}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 flex flex-col gap-space-md">
          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="schema" tone="text-secondary" title="Evaluation Pipeline" sub="Report Figure 13 / 14 — every resume follows the same validated path." />
            {[["upload_file", "Validate", "Extension, size and magic-byte checks; unreadable files are rejected."],
              ["text_snippet", "Extract", "pdfplumber (PDF) / python-docx (DOCX) raw text extraction."],
              ["neurology", "Parse (LLM)", "Llama 3 via Ollama returns a JSON-schema profile; email/phone are redacted before the prompt."],
              ["tune", "Score", "Per-criterion LLM scores → backend applies rubric weights → 0–100 suitability."],
              ["finance", "Benchmark", "Market salary (RapidAPI / GCC dataset, cached) → Cost-to-Ability ratio."],
              ["description", "Report", "Evaluation report generated, batch re-ranked, audit entry written."]].map(([ic, t, d], i) => (
              <div key={t} className="flex items-start gap-space-sm">
                <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center flex-shrink-0"><Icon n={ic} className="text-base text-primary" /></div>
                <div><div className="font-mono text-label-md text-on-surface">{i + 1}. {t}</div><div className="text-body-sm text-on-surface-variant">{d}</div></div>
              </div>
            ))}
          </div>
          <div className="card flex flex-col gap-space-sm">
            <SectionTitle icon="history" title="Recent Submissions" />
            <div className="flex flex-col divide-y divide-white/5">
              {recent.slice(0, 12).map((a) => (
                <button key={a.application_id} onClick={() => nav(`/candidates/${a.candidate_id}`)} className="flex items-center justify-between py-space-xs text-left hover:bg-surface-container/50 px-1 rounded">
                  <div className="min-w-0"><div className="text-body-sm text-on-surface truncate">{a.candidate?.name}</div>
                    <div className="font-mono text-label-sm text-outline">{a.job_code} · {a.source === "portal" ? "applicant portal" : a.uploaded_by_name} · {dateTime(a.submitted_at)}</div></div>
                  <div className="flex items-center gap-space-sm"><span className={STATUS[a.status]?.chip || "chip-neutral"}>{STATUS[a.status]?.label || a.status}</span><ScoreText v={a.suitability_score} className="text-label-md" /></div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
