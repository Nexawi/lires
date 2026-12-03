import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { download } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import { useBatch } from "../lib/batch";
import { date, fmt } from "../lib/format";
import { type Column, EmptyState, ErrorState, Icon, IconButton, Input, PageHeader, Select, StatusBadge, Table, Truncate } from "../ui";

interface Row { report_id: number; application_id: number; candidate_name: string; current_title: string; job_title: string; job_code: string;
  suitability_score: number; cost_to_ability_ratio: number; verdict: string; tier: string; finalized: boolean; status: string; generated_at: string }

export default function ReportsPage() {
  const { jobs, job } = useBatch();
  const nav = useNavigate();
  const [jobId, setJobId] = useState<string>("");
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  useEffect(() => { if (!jobId && job) setJobId(String(job.job_id)); }, [job?.job_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => setQDeb(q), 250); return () => clearTimeout(t); }, [q]);
  const p = new URLSearchParams();
  if (jobId && jobId !== "all") p.set("job_id", jobId);
  if (qDeb) p.set("q", qDeb);
  const list = useApi<{ items: Row[] }>(keys.reports(p.toString()), `/reports?${p}`, { enabled: !!jobId || !job });
  const rows = list.data?.items ?? [];

  const oneJob = !!jobId && jobId !== "all";
  const columns: Column<Row>[] = [
    { id: "cand", header: "Candidate", cell: (r) => (
      <div className="min-w-0 py-1.5"><Truncate text={r.candidate_name} className="font-medium" max="240px" />
        <Truncate text={r.current_title || "—"} className="text-sm text-ink-3" max="240px" /></div>) },
    ...(oneJob ? [] : [{ id: "job", header: "Job", hideBelow: 1024, cell: (r: Row) => <Truncate text={r.job_title} max="220px" /> }]),
    { id: "score", header: "Score", align: "right", cell: (r) => fmt(r.suitability_score) },
    { id: "verdict", header: "Recommendation", hideBelow: 1280, cell: (r) => <span className="whitespace-nowrap">{r.verdict || "—"}</span> },
    { id: "state", header: "Report", cell: (r) => r.finalized ? <StatusBadge status="hired" label="Final" /> : <StatusBadge status="evaluated" label="Draft" /> },
    { id: "date", header: "Generated", align: "right", hideBelow: 1024, cell: (r) => date(r.generated_at) },
    { id: "dl", header: <span className="sr-only">Download</span>, align: "right", cell: (r) => (
      <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        <IconButton icon="picture_as_pdf" label={`PDF report for ${r.candidate_name}`} onClick={() => download(`/reports/${r.report_id}/pdf`, "report.pdf")} />
        <IconButton icon="table_view" label={`CSV for ${r.candidate_name}`} onClick={() => download(`/reports/${r.report_id}/csv`, "report.csv")} />
      </div>) },
  ];

  return (
    <>
      <PageHeader title="Reports" summary={list.data ? <><span className="num">{rows.length}</span> reports · <span className="num">{rows.filter((r) => r.finalized).length}</span> final</> : "Evaluation reports, ready to export"}
        actions={<>
          <Select aria-label="Job" className="w-auto min-w-[16rem] max-w-[28rem]" value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="all">All jobs</option>
            {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.title}</option>)}
          </Select>
          <label className="relative w-60"><Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
            <Input aria-label="Search reports" placeholder="Candidate name" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" /></label>
        </>} />
      {list.isError ? <ErrorState message="Reports couldn't be loaded." onRetry={() => list.refetch()} /> : (
        <Table columns={columns} rows={rows} rowKey={(r) => r.report_id} loading={list.isPending} caption="Evaluation reports"
          onRowClick={(r) => nav(`/reports/${r.report_id}`)}
          empty={<EmptyState icon="description" title={qDeb ? "No reports match" : "No reports yet"} hint={qDeb ? undefined : "A report is created when a CV finishes scoring."} />} />
      )}
    </>
  );
}
