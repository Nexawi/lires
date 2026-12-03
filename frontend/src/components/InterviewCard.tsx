import { useState } from "react";
import { api, errMsg } from "../api/client";
import type { Interview } from "../api/types";
import { downloadIcs, fullDateTime, IV_STATUS, MODE_LABEL } from "../lib/ics";
import { Button, Dialog, Field, FormAlert, Icon, StatusBadge, Textarea, useToast } from "../ui";

const IV_TONE: Record<string, string> = { scheduled: "interview", confirmed: "hired", reschedule_requested: "hold", cancelled: "withdrawn", completed: "evaluated" };

/** A candidate's interview: confirm, ask for another time, or add it to a calendar. */
export function InterviewCard({ iv, title, onChange }: { iv: Interview; title: string; onChange: () => void }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirmIt() {
    setBusy(true);
    try { await api.post(`/me/interviews/${iv.interview_id}/confirm`); toast("Interview confirmed"); onChange(); }
    catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); }
  }
  async function request() {
    setError("");
    try { await api.post(`/me/interviews/${iv.interview_id}/reschedule-request`, { message: msg }); setAsk(false); setMsg(""); toast("Request sent to the hiring team"); onChange(); }
    catch (e) { setError(errMsg(e)); }
  }

  const where = iv.mode === "online" && iv.meeting_link
    ? <a className="text-accent hover:underline" href={iv.meeting_link} target="_blank" rel="noreferrer">Join link</a>
    : iv.location;
  return (
    <section aria-label="Interview" className="rounded-panel border border-accent/30 bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2"><Icon n="event" className="text-[20px] text-accent" />
          <span className="text-md font-semibold">Interview</span></div>
        <StatusBadge status={IV_TONE[iv.status] ?? "evaluated"} label={IV_STATUS[iv.status]?.label ?? iv.status} />
      </div>
      <dl className="grid gap-x-8 gap-y-2 px-5 py-4 text-base sm:grid-cols-[120px_1fr]">
        <dt className="text-ink-3">When</dt><dd className="num">{fullDateTime(iv.scheduled_at)} · {iv.duration_min} min</dd>
        <dt className="text-ink-3">Where</dt><dd>{MODE_LABEL[iv.mode]}{where ? <> · {where}</> : null}</dd>
        {iv.interviewers && <><dt className="text-ink-3">With</dt><dd>{iv.interviewers}</dd></>}
        {iv.notes_to_candidate && <><dt className="text-ink-3">Notes</dt><dd>{iv.notes_to_candidate}</dd></>}
        {iv.candidate_response && iv.status === "reschedule_requested" && <><dt className="text-ink-3">Your message</dt><dd>“{iv.candidate_response}”</dd></>}
      </dl>
      {iv.status !== "cancelled" && iv.status !== "completed" && (
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
          {iv.can_respond && <Button variant="primary" icon="check" busy={busy} onClick={confirmIt}>Confirm</Button>}
          {iv.status === "scheduled" && iv.can_respond && <Button icon="schedule" onClick={() => setAsk(true)}>Request another time</Button>}
          <Button variant="ghost" icon="calendar_add_on" onClick={() => downloadIcs(iv, title)}>Add to calendar</Button>
        </div>
      )}
      <Dialog open={ask} onClose={() => setAsk(false)} title="Request another time"
        footer={<><Button onClick={() => setAsk(false)}>Cancel</Button><Button variant="primary" onClick={request} disabled={!msg.trim()}>Send request</Button></>}>
        <Field label="Which times suit you?">{(id) => <Textarea id={id} maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)}
          placeholder="For example: any afternoon next week, or Sunday morning." />}</Field>
        {error && <div className="mt-3"><FormAlert message={error} /></div>}
      </Dialog>
    </section>
  );
}
