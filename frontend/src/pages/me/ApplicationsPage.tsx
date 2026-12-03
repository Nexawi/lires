import { useNavigate } from "react-router-dom";
import type { CandidateApplication } from "../../api/types";
import { date } from "../../lib/format";
import { fullDateTime } from "../../lib/ics";
import { Button, EmptyState, ErrorState, PageHeader, RangeBar, StatusBadge, Table, Truncate, type Column } from "../../ui";
import { isScreening, useMyApplications } from "./shared";

export function ScoreCell({ a }: { a: CandidateApplication }) {
  if (a.score !== null) return <RangeBar mode="threshold" label="Your score" value={a.score} threshold={a.job.threshold ?? 75} />;
  return <span className="text-sm text-ink-3">{isScreening(a) ? "Screening…" : "Not scored"}</span>;
}

export default function ApplicationsPage() {
  const nav = useNavigate();
  const q = useMyApplications();
  const items = q.data?.items ?? [];
  const cols: Column<CandidateApplication>[] = [
    { id: "job", header: "Job", cell: (a) => <div className="min-w-0"><Truncate text={a.job.title} className="font-medium" max="360px" />
      <Truncate text={a.job.company_name ?? ""} className="text-sm text-ink-2" max="360px" /></div> },
    { id: "stage", header: "Stage", cell: (a) => <StatusBadge status={a.status} label={a.stage_label} />, width: "150px" },
    { id: "score", header: "Score", cell: (a) => <ScoreCell a={a} />, width: "240px" },
    { id: "next", header: "Interview", cell: (a) => a.active_interview ? <span className="num text-sm">{fullDateTime(a.active_interview.scheduled_at)}</span> : <span className="text-ink-3">—</span>, hideBelow: 1024 },
    { id: "applied", header: "Applied", cell: (a) => <span className="num text-sm text-ink-2">{date(a.submitted_at)}</span>, width: "120px", hideBelow: 768 },
  ];
  return (
    <>
      <PageHeader title="Applications" summary="Every job you applied to and where it stands. The score is how well your CV matches the job; the shaded part of each bar is that job's pass mark." />
      {q.isError ? <ErrorState message="Your applications couldn't be loaded." onRetry={() => q.refetch()} />
        : <Table caption="Your applications" columns={cols} rows={items} rowKey={(a) => a.application_id} loading={q.isPending} skeletonRows={4}
            onRowClick={(a) => nav(`/me/applications/${a.application_id}`)}
            empty={<EmptyState icon="assignment" title="No applications yet" hint="Your CV is only read by the AI when you apply to a job."
              action={<Button variant="primary" onClick={() => nav("/me/jobs")}>Find jobs</Button>} />} />}
    </>
  );
}
