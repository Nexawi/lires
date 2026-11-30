import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import type { Job } from "../api/types";
import { PageHeader } from "../components/Shell";
import { Empty, ErrorBox, Icon, Modal, ScoreBar, Segmented, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { bhd, cls, date, EDU, EDU_LABEL, fmt, scoreTone } from "../lib/format";

const BLANK: Partial<Job> = {
  title: "", department: "", location: "Manama, Bahrain", employment_type: "Full-time", description: "", requirements: "",
  min_experience: 3, education_level: "bachelor", salary_min: undefined, salary_max: undefined, threshold: 75, status: "open",
};

export default function JobsPage() {
  const { jobs, job: active, setJobId, reload } = useBatch();
  const { can, user } = useAuth();
  const canPublish = user?.company?.status === "approved" && !!user?.email_verified;
  const publishHint = user?.company?.status !== "approved" ? "Your company is awaiting approval" : "Verify your email first";
  const toast = useToast();
  const nav = useNavigate();
  const [filter, setFilter] = useState<"all" | "open" | "draft" | "closed">("all");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<Job> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const manager = can("admin", "manager");

  useEffect(() => { reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => jobs.filter((j) => (filter === "all" || j.status === filter) &&
    (!q || `${j.title} ${j.code} ${j.department}`.toLowerCase().includes(q.toLowerCase()))), [jobs, filter, q]);

  const totals = useMemo(() => ({
    open: jobs.filter((j) => j.status === "open").length,
    applicants: jobs.reduce((s, j) => s + (j.applicant_count || 0), 0),
    recommended: jobs.reduce((s, j) => s + (j.recommended_count || 0), 0),
  }), [jobs]);

  async function save() {
    if (!edit) return;
    setBusy(true); setError("");
    try {
      const body = { ...edit };
      if (edit.job_id) await api.put(`/jobs/${edit.job_id}`, body);
      else {
        const r = await api.post("/jobs", body);
        setJobId(r.data.job.job_id);
        toast(`Requisition ${r.data.job.code} created with the default rubric — tailor it next.`);
        setEdit(null); await reload(); nav(`/rubrics/${r.data.job.job_id}`); return;
      }
      toast("Job posting saved"); setEdit(null); await reload();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function setStatus(j: Job, status: Job["status"]) {
    try { await api.put(`/jobs/${j.job_id}`, { status }); toast(`${j.code} is now ${status}`); reload(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  async function remove(j: Job) {
    if (!confirm(j.applicant_count ? `${j.code} has applications — it will be closed instead of deleted. Continue?` : `Delete ${j.code}?`)) return;
    try { const r = await api.delete(`/jobs/${j.job_id}`); toast(r.data.closed ? "Requisition closed (applications retained)" : "Requisition deleted"); reload(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  const set = (k: keyof Job, v: any) => setEdit((e) => ({ ...e!, [k]: v }));

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">FR-03 · Job Description Management</span>}
        title="Job Postings & Requisitions"
        chips={<>
          <span className="pill bg-secondary-container/20 text-secondary">{totals.open} open</span>
          <span className="pill bg-surface-container-highest text-on-surface">{totals.applicants} applicants</span>
          <span className="pill bg-primary-container/20 text-primary">{totals.recommended} recommended</span>
        </>}
        actions={manager && <button className="btn-primary" onClick={() => { setError(""); setEdit({ ...BLANK, status: canPublish ? "open" : "draft" }); }}><Icon n="add" />New Requisition</button>} />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-sm">
        <Segmented value={filter} onChange={setFilter} options={[{ v: "all", label: `All (${jobs.length})` }, { v: "open", label: "Open" }, { v: "draft", label: "Draft" }, { v: "closed", label: "Closed" }]} />
        <div className="flex items-center h-9 px-space-sm rounded-lg bg-surface-container-high gap-1.5 w-full md:w-80">
          <Icon n="filter_alt" className="text-outline text-base" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title, code, department…" className="w-full bg-transparent outline-none text-body-sm" />
        </div>
      </div>

      {list.length === 0 ? <div className="card"><Empty icon="work_off" title="No requisitions match" hint={manager ? "Create a requisition to start evaluating candidates." : "Ask an HR Manager to open a requisition."} /></div> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-space-md">
          {list.map((j) => {
            const isActive = active?.job_id === j.job_id;
            return (
              <div key={j.job_id} className={cls("bg-[#111827] rounded-2xl p-space-lg border flex flex-col gap-space-md transition-shadow",
                isActive ? "border-primary-container/60 shadow-[0_0_16px_-2px_rgba(79,70,229,0.35)]" : "border-white/[0.08]")}>
                <div className="flex items-start justify-between gap-space-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-space-xs flex-wrap">
                      <span className="chip-indigo">{j.code}</span>
                      <span className={j.status === "open" ? "chip-emerald" : j.status === "draft" ? "chip-amber" : "chip-neutral"}>{j.status}</span>
                      {j.rubric_locked && <span className="chip-neutral"><Icon n="lock" className="text-xs" />rubric locked</span>}
                      {isActive && <span className="chip-indigo"><Icon n="radio_button_checked" className="text-xs" />active batch</span>}
                    </div>
                    <h3 className="text-headline-md mt-space-xs truncate">{j.title}</h3>
                    <p className="font-mono text-label-sm text-on-surface-variant">{j.department} · {j.location} · {j.employment_type}</p>
                  </div>
                  {manager && (
                    <div className="flex gap-1">
                      <button className="btn-icon" title="Edit details" onClick={() => { setError(""); setEdit({ ...j }); }}><Icon n="edit" className="text-base" /></button>
                      <button className="btn-icon hover:text-error" title="Close / delete" onClick={() => remove(j)}><Icon n="delete" className="text-base" /></button>
                    </div>
                  )}
                </div>
                <p className="text-body-sm text-on-surface-variant line-clamp-2">{j.description || j.requirements || "No description."}</p>
                <div className="grid grid-cols-4 gap-space-sm">
                  {[["Applicants", j.applicant_count], ["Evaluated", j.evaluated_count], ["Recommended", j.recommended_count], ["Threshold", j.threshold]].map(([l, v]) => (
                    <div key={l as string} className="bg-surface-container-lowest rounded-lg p-space-sm">
                      <div className="font-mono text-label-sm text-outline uppercase">{l}</div>
                      <div className="font-mono text-label-lg text-on-surface">{fmt(v as number)}</div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between font-mono text-label-sm text-on-surface-variant">
                    <span>Avg suitability <span className={scoreTone(j.avg_score, j.threshold).text}>{fmt(j.avg_score)}</span></span>
                    <span>Top {fmt(j.top_score)} · {bhd(j.salary_min)}–{bhd(j.salary_max)}</span>
                  </div>
                  <ScoreBar value={j.avg_score} threshold={j.threshold} />
                </div>
                <div className="flex flex-wrap gap-1">
                  {j.criteria.map((c) => <span key={c.name} className="chip-neutral">{c.name} · {c.weight}%</span>)}
                </div>
                <div className="flex items-center gap-space-xs flex-wrap pt-space-xs border-t border-white/5">
                  {!isActive && <button className="btn-secondary h-8 text-body-sm" onClick={() => setJobId(j.job_id)}><Icon n="radio_button_checked" className="text-sm" />Set active</button>}
                  <button className="btn-secondary h-8 text-body-sm" onClick={() => { setJobId(j.job_id); nav("/leaderboard"); }}><Icon n="leaderboard" className="text-sm" />Leaderboard</button>
                  {j.status !== "closed" && <button className="btn-secondary h-8 text-body-sm" onClick={() => { setJobId(j.job_id); nav("/upload"); }}><Icon n="upload_file" className="text-sm" />Upload</button>}
                  {manager && <button className="btn-secondary h-8 text-body-sm" onClick={() => nav(`/rubrics/${j.job_id}`)}><Icon n="rule" className="text-sm" />Rubric</button>}
                  {manager && j.status !== "open" && <button className="btn-ghost" disabled={!canPublish} title={canPublish ? "" : publishHint} onClick={() => setStatus(j, "open")}>{j.status === "draft" ? "Publish" : "Reopen"}</button>}
                  {manager && j.status === "open" && <button className="btn-ghost" onClick={() => setStatus(j, "closed")}>Close</button>}
                  <span className="ml-auto font-mono text-label-sm text-outline">{date(j.created_at)} · {j.created_by_name}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit?.job_id ? `Edit ${edit.code}` : "New requisition"}
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="save" />}{edit?.job_id ? "Save changes" : "Create & configure rubric"}</button></>}>
        {edit && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            <Field label="Job title *"><input className="input" value={edit.title || ""} onChange={(e) => set("title", e.target.value)} placeholder="Senior Full Stack Engineer" /></Field>
            <Field label="Department"><input className="input" value={edit.department || ""} onChange={(e) => set("department", e.target.value)} placeholder="Engineering" /></Field>
            <Field label="Location"><input className="input" value={edit.location || ""} onChange={(e) => set("location", e.target.value)} /></Field>
            <Field label="Employment type"><select className="select" value={edit.employment_type} onChange={(e) => set("employment_type", e.target.value)}>
              {["Full-time", "Part-time", "Contract", "Internship"].map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Minimum experience (years)"><input className="input" type="number" min={0} step={0.5} value={edit.min_experience ?? ""} onChange={(e) => set("min_experience", e.target.value)} /></Field>
            <Field label="Minimum education"><select className="select" value={edit.education_level} onChange={(e) => set("education_level", e.target.value)}>
              {EDU.map((x) => <option key={x} value={x}>{EDU_LABEL[x]}</option>)}</select></Field>
            <Field label="Salary range (BHD / month)"><div className="flex gap-space-sm">
              <input className="input" type="number" placeholder="Min" value={edit.salary_min ?? ""} onChange={(e) => set("salary_min", e.target.value)} />
              <input className="input" type="number" placeholder="Max" value={edit.salary_max ?? ""} onChange={(e) => set("salary_max", e.target.value)} /></div></Field>
            <Field label={`Recommendation threshold: ${edit.threshold}`}><input type="range" min={50} max={95} value={edit.threshold ?? 75} onChange={(e) => set("threshold", Number(e.target.value))} className="w-full mt-3" /></Field>
            <Field label="Description" full><textarea className="textarea" rows={3} value={edit.description || ""} onChange={(e) => set("description", e.target.value)} /></Field>
            <Field label="Requirements" full><textarea className="textarea" rows={3} value={edit.requirements || ""} onChange={(e) => set("requirements", e.target.value)} placeholder="5+ years… React 18… PostgreSQL…" /></Field>
            <Field label="Status"><select className="select" value={edit.status} onChange={(e) => set("status", e.target.value)}>
              {["open", "draft", "closed"].map((x) => <option key={x} disabled={x === "open" && !canPublish && edit.status !== "open"}>{x}</option>)}</select></Field>
            {error && <div className="md:col-span-2"><ErrorBox msg={error} /></div>}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return <label className={cls("flex flex-col gap-1", full && "md:col-span-2")}><span className="label">{label}</span>{children}</label>;
}
