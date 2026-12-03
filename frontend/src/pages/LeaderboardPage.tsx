import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, download, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import type { Application } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { useAuth } from "../lib/auth";
import { useBatch } from "../lib/batch";
import { date, fmt } from "../lib/format";
import { Button, type Column, EmptyState, ErrorState, Icon, Input, PageHeader, PageSkeleton, Select, StatusBadge, Table, Truncate, useToast } from "../ui";
import { ApplicantPanel, PoolScore, poolOf } from "./staff/shared";

const PER = 25;
const STAGES = [["", "All stages"], ["evaluated", "Evaluated"], ["shortlisted", "Shortlisted"], ["interview", "Interview"], ["hold", "On hold"],
  ["hired", "Hired"], ["rejected", "Not selected"], ["processing", "Screening"], ["failed", "Needs attention"], ["withdrawn", "Withdrawn"]];
const SORTS = [["rank", "Best score first"], ["car", "Best value first"], ["recent", "Newest first"], ["name", "Name"]];
const EXP = [["", "Any experience"], ["0-3", "0–3 years"], ["3-5", "3–5 years"], ["5-8", "5–8 years"], ["8-50", "8+ years"]];
const EDU = [["", "Any education"], ["diploma", "Diploma or higher"], ["bachelor", "Bachelor's or higher"], ["master", "Master's or higher"], ["phd", "Ph.D."]];

type ListResponse = { items: Application[]; total: number; pool: number[] | null };

export default function LeaderboardPage() {
  const { job, jobs, loaded, setJobId } = useBatch();
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get("q") || "");
  const [qDeb, setQDeb] = useState(q);
  const [status, setStatus] = useState(sp.get("status") || "");
  const [sort, setSort] = useState("rank");
  const [more, setMore] = useState(false);
  const [minScore, setMinScore] = useState(sp.get("min_score") || "");
  const [maxCar, setMaxCar] = useState("");
  const [exp, setExp] = useState("");
  const [edu, setEdu] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [open, setOpen] = useState<{ id: number; name: string } | null>(null);
  const [queue, setQueue] = useState<number[]>([]);

  useEffect(() => { setQ(sp.get("q") || ""); setStatus(sp.get("status") || ""); setMinScore(sp.get("min_score") || ""); }, [sp]);
  useEffect(() => { const t = setTimeout(() => setQDeb(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [job?.job_id, qDeb, status, sort, minScore, maxCar, exp, edu]);
  useEffect(() => { setSelected([]); setOpen(null); }, [job?.job_id]);

  const qs = useMemo(() => {
    const p = new URLSearchParams({ sort, page: String(page), per_page: String(PER) });
    if (qDeb) p.set("q", qDeb);
    if (status) p.set("status", status);
    if (minScore) p.set("min_score", minScore);
    if (maxCar) p.set("max_car", maxCar);
    if (exp) { const [a, b] = exp.split("-"); p.set("exp_min", a); p.set("exp_max", b); }
    if (edu) p.set("edu", edu);
    return p.toString();
  }, [sort, page, qDeb, status, minScore, maxCar, exp, edu]);

  const list = useApi<ListResponse>(keys.applicants(job?.job_id ?? null, qs), `/applications?job_id=${job?.job_id}&${qs}`, {
    enabled: !!job,
    refetchInterval: (d) => (d?.items.some((a) => a.status === "processing" || a.status === "received") ? 3000 : false),
  });
  const pool = useMemo(() => poolOf(list.data?.pool ?? []), [list.data?.pool]);
  const extra = [minScore, maxCar, exp, edu].filter(Boolean).length;
  const manager = can("manager");

  if (!job) return !loaded ? <PageSkeleton variant="table" /> : (
    <><PageHeader title="Applicants" /><EmptyState icon="work_off" title="No jobs yet"
      hint={manager ? "Create a job first. Applicants are listed per job." : "A manager needs to create a job first."}
      action={manager ? <Button variant="primary" onClick={() => nav("/jobs")}>Go to Jobs</Button> : undefined} /></>);

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER));
  const name = (a: Application) => a.candidate?.name ?? "Unknown";
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const canCompare = selected.length >= 2 && selected.length <= 4;

  async function shortlist() {
    try {
      const r = await api.post("/applications/bulk-status", { ids: selected, status: "shortlisted" });
      toast(r.data.updated ? `${r.data.updated} shortlisted` : "They were already shortlisted", r.data.updated ? "ok" : "info");
      setSelected([]); list.refetch();
    } catch (e) { toast(errMsg(e), "err"); }
  }
  function clearFilters() { setMinScore(""); setMaxCar(""); setExp(""); setEdu(""); setStatus(""); setQ(""); setSp({}); }

  const columns: Column<Application>[] = [
    { id: "sel", header: <span className="sr-only">Select</span>, width: "44px", cell: (a) => (
      <input type="checkbox" aria-label={`Select ${name(a)}`} className="h-4 w-4 cursor-pointer accent-[rgb(var(--accent))]"
        checked={selected.includes(a.application_id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(a.application_id)} />) },
    { id: "cand", header: "Candidate", cell: (a) => (
      <div className="min-w-0 py-1.5">
        <Truncate text={name(a)} className="font-medium" max="260px" />
        <Truncate text={[a.candidate?.current_title, a.source === "platform" && "applied on LIRES"].filter(Boolean).join(" · ") || "—"}
          className="text-sm text-ink-3" max="260px" />
      </div>) },
    { id: "score", header: "Score against the pool", width: "34%", cell: (a) =>
      a.status === "processing" || a.status === "received" ? <span className="text-sm text-ink-3">Screening…</span>
        : a.status === "failed" ? <StatusBadge status="failed" />
        : <PoolScore value={a.suitability_score} pool={pool} label={`${name(a)} score`} /> },
    { id: "car", header: "BHD per point", align: "right", hideBelow: 1024, cell: (a) => fmt(a.cost_to_ability_ratio, 2) },
    { id: "stage", header: "Stage", cell: (a) => <StatusBadge status={a.status} /> },
    { id: "applied", header: "Applied", align: "right", hideBelow: 1440, cell: (a) => date(a.submitted_at) },
  ];

  return (
    <>
      <PageHeader title="Applicants"
        summary={<>{job.title} · <span className="num">{total}</span> {total === 1 ? "applicant" : "applicants"} · pass mark <span className="num">{job.threshold}</span></>}
        actions={<>
          <Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={job.job_id} onChange={(e) => setJobId(Number(e.target.value))}>
            {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}
          </Select>
          <Button variant="ghost" icon="download" onClick={() => download(`/applications/export.csv?job_id=${job.job_id}`, "applicants.csv")}>Export</Button>
        </>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative w-72"><Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
          <Input aria-label="Search applicants" placeholder="Name, title or skill" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" /></label>
        <Select aria-label="Stage" className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select aria-label="Sort" className="w-48" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Button variant="ghost" icon="tune" aria-expanded={more} onClick={() => setMore(!more)}>More filters{extra ? ` (${extra})` : ""}</Button>
        {(extra > 0 || status || q) && <Button variant="ghost" onClick={clearFilters}>Clear</Button>}
      </div>
      {more && (
        <div className="mb-4 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4">
          <label className="flex flex-col gap-1 text-sm text-ink-2">Minimum score
            <Input type="number" min={0} max={100} className="w-28" value={minScore} onChange={(e) => setMinScore(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">Most BHD per point
            <Input type="number" min={0} className="w-32" value={maxCar} onChange={(e) => setMaxCar(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">Experience
            <Select className="w-40" value={exp} onChange={(e) => setExp(e.target.value)}>{EXP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
          <label className="flex flex-col gap-1 text-sm text-ink-2">Education
            <Select className="w-48" value={edu} onChange={(e) => setEdu(e.target.value)}>{EDU.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
        </div>
      )}

      {list.data && pool.n > 0 && !pool.band && (
        <p className="mb-3 text-sm text-ink-2">Too few applicants for a range. Scores show without one until four are scored.</p>
      )}

      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-panel border border-line bg-surface-2 px-4 py-2" role="region" aria-label="Selected applicants">
          <span className="num text-base font-medium">{selected.length} selected</span>
          <Button size="sm" variant="primary" icon="compare_arrows" disabled={!canCompare} onClick={() => nav(`/benchmark?ids=${selected.join(",")}`)}>Compare</Button>
          {selected.length > 4 ? <span className="text-sm text-ink-3">Compare up to 4</span>
            : selected.length < 2 && <span className="text-sm text-ink-3">Select 2 to 4 to compare</span>}
          <Button size="sm" icon="event" onClick={() => setQueue([...selected])}>Schedule interviews</Button>
          {manager && <Button size="sm" onClick={shortlist}>Shortlist</Button>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected([])}>Clear selection</Button>
        </div>
      )}

      {list.isError ? <ErrorState message="The applicant list couldn't be loaded." onRetry={() => list.refetch()} /> : (
        <Table columns={columns} rows={items} rowKey={(a) => a.application_id} loading={list.isPending} caption={`Applicants for ${job.title}`}
          selectedKey={open?.id ?? null} onRowClick={(a) => setOpen({ id: a.application_id, name: name(a) })}
          empty={<EmptyState icon="person_search" title={extra || status || q ? "No applicants match these filters" : "No applicants yet"}
            hint={extra || status || q ? undefined : "Applicants appear here when they apply or when your team adds CVs."}
            action={!(extra || status || q) && job.status !== "closed" ? <Button onClick={() => nav("/upload")}>Add CVs</Button> : undefined} />} />
      )}
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-2">
          <span className="num">{(page - 1) * PER + 1}–{Math.min(page * PER, total)} of {total}</span>
          <div className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}

      <ApplicantPanel id={open?.id ?? null} name={open?.name ?? ""} onClose={() => setOpen(null)} />
      <InterviewDialog open={queue.length > 0} applicationId={queue[0]}
        candidateName={(items.find((x) => x.application_id === queue[0])?.candidate?.name ?? "") + (queue.length > 1 ? ` (${queue.length - 1} more after this)` : "")}
        onClose={() => setQueue((x) => x.slice(1))} onDone={() => { setSelected([]); list.refetch(); }} />
    </>
  );
}
