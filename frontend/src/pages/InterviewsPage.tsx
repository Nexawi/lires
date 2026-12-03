import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Interview } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { MODE_LABEL } from "../lib/ics";
import { Button, type Column, Dialog, EmptyState, ErrorState, PageHeader, Segmented, StatusBadge, Table, Tooltip, Truncate, useToast } from "../ui";

type When = "upcoming" | "past" | "all";
type Row = Interview & { candidate_name: string; job_title: string; job_code?: string; candidate_registered?: boolean; candidate_id?: number;
  candidate_response?: string | null };

const STATUS: Record<string, { tone: string; label: string }> = {
  scheduled: { tone: "interview", label: "Waiting for reply" }, confirmed: { tone: "hired", label: "Confirmed" },
  reschedule_requested: { tone: "hold", label: "Asked for another time" }, completed: { tone: "evaluated", label: "Completed" },
  cancelled: { tone: "withdrawn", label: "Cancelled" },
};
const OPEN = ["scheduled", "confirmed", "reschedule_requested"];
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default function InterviewsPage() {
  const toast = useToast();
  const nav = useNavigate();
  const [filter, setFilter] = useState<When>("upcoming");
  const q = useApi<{ items: Row[] }>(keys.interviews(filter), `/interviews?when=${filter}`);
  const [edit, setEdit] = useState<Row | null>(null);
  const [cancel, setCancel] = useState<Row | null>(null);
  const [busy, setBusy] = useState("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["interviews"] });
  async function act(iv: Row, action: "cancel" | "complete" | "confirm") {
    setBusy(`${action}${iv.interview_id}`);
    try {
      await api.post(`/interviews/${iv.interview_id}/${action}`);
      toast(action === "cancel" ? "Interview cancelled. The candidate has been told." : action === "confirm" ? "Marked as confirmed" : "Marked as completed");
      setCancel(null); refresh();
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  const columns: Column<Row>[] = [
    { id: "when", header: "When", cell: (iv) => <span className="num whitespace-nowrap">{when(iv.scheduled_at)}</span> },
    { id: "cand", header: "Candidate", cell: (iv) => (
      <div className="min-w-0 py-1.5"><Truncate text={iv.candidate_name} className="font-medium" max="220px" />
        <span className="block text-sm text-ink-3">{MODE_LABEL[iv.mode]} · {iv.duration_min} min{iv.candidate_registered === false ? " · invited by email" : ""}</span></div>) },
    { id: "job", header: "Job", hideBelow: 1024, cell: (iv) => <Truncate text={iv.job_title} max="220px" /> },
    { id: "status", header: "Status", cell: (iv) => {
      const s = STATUS[iv.status] ?? { tone: "evaluated", label: iv.status };
      const badge = <StatusBadge status={s.tone} label={s.label} />;
      return iv.status === "reschedule_requested" && iv.candidate_response ? <Tooltip content={`“${iv.candidate_response}”`}>{badge}</Tooltip> : badge;
    } },
    { id: "act", header: <span className="sr-only">Actions</span>, align: "right", cell: (iv) => OPEN.includes(iv.status) ? (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="ghost" onClick={() => setEdit(iv)}>Reschedule</Button>
        {iv.candidate_registered === false && iv.status !== "confirmed" &&
          <Button size="sm" variant="ghost" busy={busy === `confirm${iv.interview_id}`} onClick={() => act(iv, "confirm")}>Mark confirmed</Button>}
        <Button size="sm" variant="ghost" busy={busy === `complete${iv.interview_id}`} onClick={() => act(iv, "complete")}>Completed</Button>
        <Button size="sm" variant="ghost" className="text-critical" onClick={() => setCancel(iv)}>Cancel</Button>
      </div>) : null },
  ];

  return (
    <>
      <PageHeader title="Interviews" summary="Schedule interviews from an applicant's page or panel."
        actions={<Segmented label="Show" value={filter} onChange={setFilter} options={[{ v: "upcoming", label: "Upcoming" }, { v: "past", label: "Past" }, { v: "all", label: "All" }]} />} />
      {q.isError ? <ErrorState message="The interviews couldn't be loaded." onRetry={() => q.refetch()} /> : (
        <Table columns={columns} rows={q.data?.items ?? []} rowKey={(iv) => iv.interview_id} loading={q.isPending} caption="Interviews"
          onRowClick={(iv) => iv.candidate_id && nav(`/candidates/${iv.candidate_id}?app=${iv.application_id}`)}
          empty={<EmptyState icon="event_busy" title={filter === "upcoming" ? "No interviews coming up" : "No interviews here"}
            action={<Link to="/leaderboard" className="text-accent hover:underline">Go to Applicants</Link>} />} />
      )}
      <InterviewDialog open={!!edit} onClose={() => setEdit(null)} existing={edit} candidateName={edit?.candidate_name} onDone={refresh} />
      <Dialog open={!!cancel} onClose={() => setCancel(null)} title={`Cancel the interview with ${cancel?.candidate_name}?`}
        footer={<><Button onClick={() => setCancel(null)}>Keep it</Button>
          <Button variant="danger" busy={!!cancel && busy === `cancel${cancel.interview_id}`} onClick={() => cancel && act(cancel, "cancel")}>Cancel interview</Button></>}>
        <p>The candidate is told by email and in LIRES.</p>
      </Dialog>
    </>
  );
}
