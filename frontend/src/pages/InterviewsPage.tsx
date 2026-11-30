import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg } from "../api/client";
import type { Interview } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { PageHeader } from "../components/Shell";
import { Empty, Icon, Loading, Segmented, useToast } from "../components/ui";
import { fullDateTime, IV_STATUS, MODE_LABEL } from "../lib/ics";

export default function InterviewsPage() {
  const toast = useToast();
  const [when, setWhen] = useState<"upcoming" | "past" | "all">("upcoming");
  const [items, setItems] = useState<Interview[] | null>(null);
  const [edit, setEdit] = useState<Interview | null>(null);

  const load = () => api.get(`/interviews?when=${when}`).then((r) => setItems(r.data.items));
  useEffect(() => { setItems(null); load(); }, [when]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(iv: Interview, action: "cancel" | "complete" | "confirm") {
    if (action === "cancel" && !confirm(`Cancel the interview with ${iv.candidate_name}? They'll be notified.`)) return;
    try { await api.post(`/interviews/${iv.interview_id}/${action}`); toast(`Interview ${action === "cancel" ? "cancelled" : action === "confirm" ? "confirmed" : "marked completed"}`); load(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span>Schedule interviews from the Candidate Leaderboard</span>} title="Interviews"
        actions={<Segmented value={when} onChange={setWhen} options={[{ v: "upcoming", label: "Upcoming" }, { v: "past", label: "Past & closed" }, { v: "all", label: "All" }]} />} />
      {!items ? <Loading /> : items.length === 0 ? <div className="card"><Empty icon="event_busy" title="No interviews here"
        hint="Open a candidate in the leaderboard and choose “Schedule interview”." action={<Link to="/leaderboard" className="btn-primary mt-space-sm">Go to leaderboard</Link>} /></div> : (
        <div className="flex flex-col gap-space-sm">
          {items.map((iv) => {
            const open = ["scheduled", "confirmed", "reschedule_requested"].includes(iv.status);
            return (
              <div key={iv.interview_id} className="card flex flex-col lg:flex-row lg:items-center gap-space-md">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-space-sm flex-wrap">
                    <span className="text-headline-sm">{iv.candidate_name}</span>
                    <span className={IV_STATUS[iv.status].chip}>{IV_STATUS[iv.status].label}</span>
                    {!iv.candidate_registered && <span className="chip-neutral" title="Uploaded CV — no LIRES account, invited by email only">email-only</span>}
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{iv.job_title} · {iv.job_code}</p>
                  <p className="text-body-md mt-1">{fullDateTime(iv.scheduled_at)} · {iv.duration_min} min · {MODE_LABEL[iv.mode]}{iv.mode === "online" ? "" : iv.location ? ` · ${iv.location}` : ""}</p>
                  {iv.interviewers && <p className="font-mono text-label-sm text-outline">With {iv.interviewers}</p>}
                  {iv.status === "reschedule_requested" && iv.candidate_response &&
                    <p className="mt-space-xs text-body-sm text-primary"><Icon n="chat" className="text-sm" /> Candidate: “{iv.candidate_response}”</p>}
                </div>
                <div className="flex gap-space-xs flex-wrap">
                  {open && <button className="btn-outline" onClick={() => setEdit(iv)}><Icon n="edit_calendar" className="text-base" />Reschedule</button>}
                  {open && !iv.candidate_registered && iv.status !== "confirmed" && <button className="btn-secondary" onClick={() => act(iv, "confirm")}>Mark confirmed</button>}
                  {open && <button className="btn-secondary" onClick={() => act(iv, "complete")}><Icon n="task_alt" className="text-base" />Completed</button>}
                  {open && <button className="btn-ghost hover:text-error" onClick={() => act(iv, "cancel")}>Cancel</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <InterviewDialog open={!!edit} onClose={() => setEdit(null)} existing={edit} candidateName={edit?.candidate_name} onDone={() => load()} />
    </div>
  );
}
