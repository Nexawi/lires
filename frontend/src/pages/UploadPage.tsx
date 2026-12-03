import { DragEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { queryClient, useApi } from "../api/query";
import type { Application } from "../api/types";
import { useBatch } from "../lib/batch";
import { cls, fmt } from "../lib/format";
import { Button, FormAlert, Icon, IconButton, PageHeader, Section, Select, StatusBadge, useToast } from "../ui";

const STEPS = ["Queued", "Extracting text", "Reading the CV", "Scoring against the criteria", "Comparing with the market", "Completed"];
const MAX_FILES = 50, MAX_MB = 10;
const PENDING = ["received", "processing"];

type Polled = { application_id: number; status: string; stage_note?: string; suitability_score?: number | null; candidate_name: string;
  candidate_id: number; error?: string | null };
type Entry = { key: string; name: string; size: number; file?: File; application_id?: number; candidate_id?: number; error?: string };

function progressOf(e: Entry, p: Polled | undefined, uploading: number | null): { value: number; label: string } {
  if (e.error) return { value: 100, label: e.error };
  if (!e.application_id) return uploading === null ? { value: 0, label: "Ready to upload" } : { value: Math.round(uploading * 0.25), label: `Uploading ${uploading}%` };
  if (!p || PENDING.includes(p.status)) {
    const i = Math.max(0, STEPS.indexOf(p?.stage_note || "Queued"));
    return { value: 25 + Math.round((75 * i) / (STEPS.length - 1)), label: p?.stage_note || "Queued" };
  }
  return { value: 100, label: p.status === "failed" ? (p.error || "Couldn't be read") : "Scored" };
}

export default function UploadPage() {
  const { jobs, job, setJobId, reload } = useBatch();
  const toast = useToast();
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState("");
  const openJobs = jobs.filter((j) => j.status !== "closed");

  // never add CVs to a closed job: if the job in focus is closed, switch to an open one
  useEffect(() => { if (job && job.status === "closed" && openJobs.length) setJobId(openJobs[0].job_id); }, [job?.job_id, openJobs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = entries.map((e) => e.application_id).filter((x): x is number => !!x);
  const poll = useApi<{ items: Polled[] }>(["poll", ids.join(",")], `/applications/poll?ids=${ids.join(",")}`, {
    enabled: ids.length > 0, refetchInterval: (d) => (!d || d.items.some((x) => PENDING.includes(x.status)) ? 1500 : false) });
  const byId = new Map((poll.data?.items ?? []).map((x) => [x.application_id, x]));
  const pending = ids.filter((id) => { const p = byId.get(id); return !p || PENDING.includes(p.status); }).length;
  const staged = entries.filter((e) => e.file && !e.application_id && !e.error);

  const wasPending = useRef(0);
  useEffect(() => {
    if (wasPending.current > 0 && pending === 0 && ids.length) {
      toast("All CVs are scored. The applicant list is re-ranked.");
      reload(); queryClient.invalidateQueries({ queryKey: ["applicants"] }); queryClient.invalidateQueries({ queryKey: ["analytics"] });
    }
    wasPending.current = pending;
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  function addFiles(list: FileList | File[]) {
    setError("");
    const next: Entry[] = [];
    for (const f of Array.from(list)) {
      const ext = f.name.split(".").pop()?.toLowerCase();
      const key = `${f.name}:${f.size}`;
      if (entries.some((e) => e.key === key && !e.application_id) || next.some((e) => e.key === key)) continue;
      const bad = !["pdf", "docx"].includes(ext || "") ? "Only PDF and Word (.docx) files" : f.size > MAX_MB * 1024 * 1024 ? `Larger than ${MAX_MB} MB` : undefined;
      next.push({ key, name: f.name, size: f.size, file: bad ? undefined : f, error: bad });
    }
    const room = MAX_FILES - staged.length;
    if (next.filter((e) => !e.error).length > room) setError(`You can add up to ${MAX_FILES} files at once. The extra files were left out.`);
    let kept = 0;
    setEntries((es) => [...next.filter((e) => e.error || kept++ < room), ...es]);
  }

  async function upload() {
    if (!job || !staged.length) return;
    setError(""); setUploading(0);
    const fd = new FormData();
    fd.append("job_id", String(job.job_id));
    staged.forEach((e) => fd.append("files", e.file!));
    try {
      const r = await api.post("/applications/upload", fd, { onUploadProgress: (ev) => setUploading(Math.round((100 * ev.loaded) / (ev.total || 1))) });
      const created: Application[] = r.data.created;
      const rejected: { file: string; reason: string }[] = r.data.rejected ?? [];
      setEntries((es) => es.map((e) => {
        if (!e.file || e.application_id) return e;
        const bad = rejected.find((x) => x.file === e.name);
        if (bad) return { ...e, file: undefined, error: bad.reason };
        const a = created.find((x) => x.candidate?.resume_filename === e.name) ?? created[staged.indexOf(e)];
        return a ? { ...e, file: undefined, application_id: a.application_id, candidate_id: a.candidate_id, name: a.candidate?.name ? `${a.candidate.name}` : e.name } : e;
      }));
      toast(`${created.length} ${created.length === 1 ? "CV" : "CVs"} accepted. Scoring has started.`, "info");
    } catch (e) { setError(errMsg(e)); } finally { setUploading(null); }
  }

  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); };
  const closed = !job || job.status === "closed";

  return (
    <div className="max-w-[960px]">
      <PageHeader title="Add CVs" summary="PDF or Word files, up to 50 at a time and 10 MB each. Each one is scored against the job's rubric."
        actions={<Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={closed ? "" : job!.job_id} onChange={(e) => setJobId(Number(e.target.value))}>
          {closed && <option value="">Choose an open job…</option>}
          {openJobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}
        </Select>} />

      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
        className={cls("flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-panel border-2 border-dashed p-8 text-center transition-colors",
          drag ? "border-accent bg-accent-soft" : "border-line-strong bg-surface")}>
        <Icon n="upload_file" className="text-[32px] text-ink-3" />
        <p className="text-md font-medium">Drop CVs here</p>
        <Button onClick={() => input.current?.click()} disabled={closed}>Choose files</Button>
        <p className="text-sm text-ink-3">{closed ? "There is no open job to add CVs to." : <>Scored against <span className="text-ink-2">{job!.title}</span> ({job!.criteria.length} criteria)</>}</p>
        <input ref={input} type="file" multiple accept=".pdf,.docx" hidden aria-label="Choose CV files"
          onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
      </div>
      {error && <div className="mt-4"><FormAlert message={error} /></div>}

      {entries.length > 0 && (
        <Section title="Files" className="mt-8"
          aside={pending > 0 ? <span className="num">{pending} being scored</span> : staged.length ? <span className="num">{staged.length} ready</span> : undefined}>
          <ul aria-label="Files" className="divide-y divide-line rounded-panel border border-line bg-surface">
            {entries.map((e) => {
              const p = e.application_id ? byId.get(e.application_id) : undefined;
              const pr = progressOf(e, p, e.file ? uploading : null);
              const done = p && !PENDING.includes(p.status);
              const failed = !!e.error || p?.status === "failed";
              return (
                <li key={e.application_id ?? e.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,200px)_96px_32px] items-center gap-4 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium" title={e.name}>{p?.candidate_name ?? e.name}</span>
                    <span className={cls("block truncate text-sm", failed ? "text-critical" : "text-ink-3")}>{pr.label}</span>
                  </span>
                  <span role="progressbar" aria-label={`${e.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pr.value}
                    className="block h-1.5 rounded-full bg-track">
                    <span className={cls("block h-full rounded-full transition-[width] duration-500", failed ? "bg-critical" : done ? "bg-positive" : "bg-accent")} style={{ width: `${pr.value}%` }} />
                  </span>
                  <span className="num text-right">{done && !failed ? fmt(p!.suitability_score) : failed ? <StatusBadge status="failed" label="Failed" /> : ""}</span>
                  <span>{e.file && uploading === null
                    ? <IconButton icon="close" label={`Remove ${e.name}`} onClick={() => setEntries((es) => es.filter((x) => x !== e))} />
                    : done && !failed && <IconButton icon="arrow_forward" label={`Open ${p!.candidate_name}`} onClick={() => nav(`/candidates/${p!.candidate_id}?app=${p!.application_id}`)} />}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => setEntries((es) => es.filter((e) => (e.file && !e.error) || (e.application_id && PENDING.includes(byId.get(e.application_id)?.status ?? "received"))))}
              disabled={uploading !== null}>Clear finished</Button>
            <div className="flex gap-2">
              {ids.length > 0 && pending === 0 && <Link to="/leaderboard" className="inline-flex h-9 items-center px-3.5 text-base text-accent hover:underline">See applicants</Link>}
              {staged.length > 0 && <Button variant="primary" icon="upload" busy={uploading !== null} disabled={closed} onClick={upload}>
                {uploading !== null ? `Uploading ${uploading}%` : `Upload and score ${staged.length}`}</Button>}
            </div>
          </div>
        </Section>
      )}
      <p className="mt-8 max-w-[70ch] text-sm text-ink-3">Each CV is read, scored per criterion with evidence from the CV, compared with the other applicants and the market, and given a report. Contact details are hidden from the AI.</p>
    </div>
  );
}
