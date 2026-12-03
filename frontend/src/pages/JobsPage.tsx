import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient } from "../api/query";
import type { Job } from "../api/types";
import { useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { bhd, date, EDU, EDU_LABEL, fmt } from "../lib/format";
import { Button, type Column, Dialog, EmptyState, Field, FormAlert, Icon, Input, PageHeader, Panel, Segmented, Select,
  StatusBadge, Table, Textarea, Tooltip, Truncate, useToast } from "../ui";

const BLANK: Partial<Job> = {
  title: "", department: "", location: "Manama, Bahrain", employment_type: "Full-time", description: "", requirements: "",
  min_experience: 3, education_level: "bachelor", salary_min: undefined, salary_max: undefined, threshold: 75, status: "open",
};
type Filter = "all" | "open" | "draft" | "closed";

export default function JobsPage() {
  const { jobs, loaded, setJobId, reload } = useBatch();
  const { can, user } = useAuth();
  const canPublish = user?.company?.status === "approved" && !!user?.email_verified;
  const publishHint = user?.company?.status !== "approved" ? "Your company is waiting for approval" : "Verify your email first";
  const toast = useToast();
  const nav = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Partial<Job> | null>(null);
  const [confirmDel, setConfirmDel] = useState<Job | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const manager = can("manager");

  const list = useMemo(() => jobs.filter((j) => (filter === "all" || j.status === filter) &&
    (!q || `${j.title} ${j.code} ${j.department}`.toLowerCase().includes(q.toLowerCase()))), [jobs, filter, q]);
  const openCount = jobs.filter((j) => j.status === "open").length;
  const applicants = jobs.reduce((s, j) => s + (j.applicant_count || 0), 0);
  const job = jobs.find((j) => j.job_id === openId) ?? null;

  async function save() {
    if (!edit) return;
    setBusy("save"); setError("");
    try {
      if (edit.job_id) { await api.put(`/jobs/${edit.job_id}`, edit); toast("Job saved"); setEdit(null); await reload(); return; }
      const r = await api.post("/jobs", edit);
      setJobId(r.data.job.job_id);
      toast(`${r.data.job.code} created with the default rubric. Tailor it next.`);
      setEdit(null); await reload(); nav(`/rubrics/${r.data.job.job_id}`);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  async function setStatus(j: Job, status: Job["status"]) {
    setBusy(status);
    try { await api.put(`/jobs/${j.job_id}`, { status }); toast(`${j.title} is now ${status}`); await reload(); }
    catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  async function remove(j: Job) {
    setBusy("delete");
    try {
      const r = await api.delete(`/jobs/${j.job_id}`);
      toast(r.data.closed ? "Job closed. Its applications are kept." : "Job deleted");
      setConfirmDel(null); setOpenId(null); await reload();
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  async function rescore(j: Job) {
    setBusy("rescore");
    try {
      const r = await api.post(`/jobs/${j.job_id}/rescore`);
      toast(`Re-scoring ${r.data.queued} CVs (${r.data.skipped_finalized} finalized ones kept as they are).`, "info");
      queryClient.invalidateQueries({ queryKey: keys.applicants(j.job_id) });
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  const go = (j: Job, path: string) => { setJobId(j.job_id); nav(path); };
  const set = (k: keyof Job, v: unknown) => setEdit((e) => ({ ...e!, [k]: v }));

  const columns: Column<Job>[] = [
    { id: "title", header: "Job", cell: (j) => (
      <div className="min-w-0 py-1.5"><Truncate text={j.title} className="font-medium" max="340px" />
        <span className="block text-sm text-ink-3">{[j.code, j.department].filter(Boolean).join(" · ")}</span></div>) },
    { id: "status", header: "Status", cell: (j) => <StatusBadge status={j.status} /> },
    { id: "apps", header: "Applicants", align: "right", cell: (j) => j.applicant_count ?? 0 },
    { id: "range", header: "In range / above", align: "right", cell: (j) => j.pool
      ? <Tooltip content={`${j.in_range_count} in the middle half of the pool (${fmt(j.pool.p25)}–${fmt(j.pool.p75)}), ${j.above_range_count} above it`}>
        <span>{j.in_range_count} / {j.above_range_count}</span></Tooltip>
      : <span className="text-ink-3" title="A range needs at least 4 scored applicants">—</span> },
    { id: "updated", header: "Updated", align: "right", hideBelow: 1024, cell: (j) => date(j.updated_at || j.created_at) },
  ];

  return (
    <>
      <PageHeader title="Jobs" summary={<><span className="num">{openCount}</span> open · <span className="num">{applicants}</span> applicants in total</>}
        actions={manager && <Button variant="primary" icon="add" onClick={() => { setError(""); setEdit({ ...BLANK, status: canPublish ? "open" : "draft" }); }}>New job</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="Status" value={filter} onChange={setFilter}
          options={[{ v: "all", label: `All ${jobs.length}` }, { v: "open", label: "Open" }, { v: "draft", label: "Draft" }, { v: "closed", label: "Closed" }]} />
        <label className="relative ml-auto w-72"><Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
          <Input aria-label="Search jobs" placeholder="Title, code or department" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" /></label>
      </div>
      <Table columns={columns} rows={list} rowKey={(j) => j.job_id} loading={!loaded} caption="Jobs" selectedKey={openId}
        onRowClick={(j) => setOpenId(j.job_id)}
        empty={<EmptyState icon="work_off" title={jobs.length ? "No jobs match" : "No jobs yet"}
          hint={jobs.length ? undefined : manager ? "Create a job to start receiving and ranking applicants." : "A manager needs to create a job first."} />} />

      <Panel open={!!job} onClose={() => setOpenId(null)} title={job?.title ?? ""}
        footer={job && <>
          {job.status !== "closed" && <Button variant="ghost" icon="upload" onClick={() => go(job, "/upload")}>Add CVs</Button>}
          <Button variant="primary" onClick={() => go(job, "/leaderboard")}>View applicants</Button>
        </>}>
        {job && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2 text-base text-ink-2"><StatusBadge status={job.status} />
              <span>{job.code} · {[job.location, job.employment_type].filter(Boolean).join(" · ")}</span></div>
            <dl className="grid grid-cols-[150px_1fr] gap-y-1.5 text-base">
              <dt className="text-ink-3">Applicants</dt><dd className="num">{job.applicant_count ?? 0} ({job.evaluated_count ?? 0} scored)</dd>
              <dt className="text-ink-3">Pool range</dt><dd className="num">{job.pool ? `${fmt(job.pool.p25)}–${fmt(job.pool.p75)}, median ${fmt(job.pool.median)}` : "Needs 4 scored applicants"}</dd>
              <dt className="text-ink-3">Pass mark</dt><dd className="num">{job.threshold} ({job.recommended_count ?? 0} at or above)</dd>
              <dt className="text-ink-3">Experience</dt><dd>{job.min_experience ? `${fmt(job.min_experience)}+ years` : "Any"}</dd>
              <dt className="text-ink-3">Education</dt><dd>{EDU_LABEL[job.education_level || "none"]}</dd>
              <dt className="text-ink-3">Salary</dt><dd className="num">{job.salary_min || job.salary_max ? `${bhd(job.salary_min)} – ${bhd(job.salary_max)}` : "—"}</dd>
              <dt className="text-ink-3">Created</dt><dd>{date(job.created_at)}{job.created_by_name ? ` by ${job.created_by_name}` : ""}</dd>
            </dl>
            <section aria-label="Rubric">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-ink-3">Rubric{job.rubric_locked && <span className="inline-flex items-center gap-0.5"><Icon n="lock" className="text-[14px]" />locked</span>}</h3>
              <ul className="divide-y divide-line rounded-control border border-line">
                {job.criteria.map((c) => <li key={c.name} className="flex justify-between gap-4 px-3 py-2 text-base"><span className="truncate">{c.name}</span><span className="num text-ink-2">{c.weight}%</span></li>)}
              </ul>
            </section>
            {manager && (
              <section aria-label="Manage" className="flex flex-wrap gap-2 border-t border-line pt-5">
                <Button size="sm" icon="edit" onClick={() => { setError(""); setEdit({ ...job }); }}>Edit details</Button>
                <Button size="sm" icon="rule" onClick={() => nav(`/rubrics/${job.job_id}`)}>Rubric</Button>
                {job.status !== "open" && <Button size="sm" disabled={!canPublish} title={canPublish ? undefined : publishHint} busy={busy === "open"}
                  onClick={() => setStatus(job, "open")}>{job.status === "draft" ? "Publish" : "Reopen"}</Button>}
                {job.status === "open" && <Button size="sm" busy={busy === "closed"} onClick={() => setStatus(job, "closed")}>Close</Button>}
                {!!job.evaluated_count && <Button size="sm" icon="sync" busy={busy === "rescore"} onClick={() => rescore(job)}>Re-score applicants</Button>}
                <Button size="sm" variant="ghost" className="text-critical" onClick={() => setConfirmDel(job)}>{job.applicant_count ? "Close and keep applications" : "Delete"}</Button>
              </section>
            )}
          </div>
        )}
      </Panel>

      <Dialog open={!!confirmDel} onClose={() => setConfirmDel(null)} title={confirmDel?.applicant_count ? "Close this job?" : "Delete this job?"}
        footer={<><Button onClick={() => setConfirmDel(null)}>Keep it</Button>
          <Button variant="danger" busy={busy === "delete"} onClick={() => confirmDel && remove(confirmDel)}>{confirmDel?.applicant_count ? "Close job" : "Delete job"}</Button></>}>
        <p>{confirmDel?.applicant_count ? `${confirmDel.title} has applications, so it will be closed instead of deleted. Its applications and reports are kept.` : `${confirmDel?.title} will be deleted.`}</p>
      </Dialog>

      <Dialog open={!!edit} onClose={() => setEdit(null)} wide title={edit?.job_id ? `Edit ${edit.title}` : "New job"}
        footer={<><Button onClick={() => setEdit(null)}>Cancel</Button>
          <Button variant="primary" busy={busy === "save"} onClick={save}>{edit?.job_id ? "Save changes" : "Create and set up the rubric"}</Button></>}>
        {edit && (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Job title">{(id) => <Input id={id} required value={edit.title || ""} onChange={(e) => set("title", e.target.value)} placeholder="Senior Full Stack Engineer" />}</Field>
            <Field label="Department">{(id) => <Input id={id} value={edit.department || ""} onChange={(e) => set("department", e.target.value)} />}</Field>
            <Field label="Location">{(id) => <Input id={id} value={edit.location || ""} onChange={(e) => set("location", e.target.value)} />}</Field>
            <Field label="Employment type">{(id) => <Select id={id} value={edit.employment_type} onChange={(e) => set("employment_type", e.target.value)}>
              {["Full-time", "Part-time", "Contract", "Internship"].map((x) => <option key={x}>{x}</option>)}</Select>}</Field>
            <Field label="Minimum experience (years)">{(id) => <Input id={id} type="number" min={0} step={0.5} value={edit.min_experience ?? ""} onChange={(e) => set("min_experience", e.target.value)} />}</Field>
            <Field label="Minimum education">{(id) => <Select id={id} value={edit.education_level} onChange={(e) => set("education_level", e.target.value)}>
              {EDU.map((x) => <option key={x} value={x}>{EDU_LABEL[x]}</option>)}</Select>}</Field>
            <Field label="Salary from (BHD a month)">{(id) => <Input id={id} type="number" value={edit.salary_min ?? ""} onChange={(e) => set("salary_min", e.target.value)} />}</Field>
            <Field label="Salary to (BHD a month)">{(id) => <Input id={id} type="number" value={edit.salary_max ?? ""} onChange={(e) => set("salary_max", e.target.value)} />}</Field>
            <Field label="Pass mark" hint="Applicants at or above it count as recommended">{(id, d) =>
              <Input id={id} aria-describedby={d} type="number" min={50} max={95} value={edit.threshold ?? 75} onChange={(e) => set("threshold", Number(e.target.value))} />}</Field>
            <Field label="Status">{(id) => <Select id={id} value={edit.status} onChange={(e) => set("status", e.target.value)}>
              {["open", "draft", "closed"].map((x) => <option key={x} value={x} disabled={x === "open" && !canPublish && edit.status !== "open"}>{x[0].toUpperCase() + x.slice(1)}</option>)}</Select>}</Field>
            <div className="md:col-span-2"><Field label="Description">{(id) => <Textarea id={id} rows={3} value={edit.description || ""} onChange={(e) => set("description", e.target.value)} />}</Field></div>
            <div className="md:col-span-2"><Field label="Requirements">{(id) => <Textarea id={id} rows={3} value={edit.requirements || ""} onChange={(e) => set("requirements", e.target.value)} placeholder="5+ years, React 18, PostgreSQL…" />}</Field></div>
            {error && <div className="md:col-span-2"><FormAlert message={error} /></div>}
          </div>
        )}
      </Dialog>
    </>
  );
}
