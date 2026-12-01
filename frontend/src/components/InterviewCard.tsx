import { useState } from "react";
import { api, errMsg } from "../api/client";
import type { Interview } from "../api/types";
import { downloadIcs, fullDateTime, IV_STATUS, MODE_LABEL } from "../lib/ics";
import { ErrorBox, Icon, Modal, useToast } from "./ui";

/** Candidate's view of one interview, with Confirm / Request another time / Add to calendar. */
export function InterviewCard({ iv, title, onChange }: { iv: Interview; title: string; onChange: () => void }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const st = IV_STATUS[iv.status];

  async function confirmIt() {
    try { await api.post(`/me/interviews/${iv.interview_id}/confirm`); toast("Interview confirmed"); onChange(); }
    catch (e) { toast(errMsg(e), "err"); }
  }
  async function request() {
    setError("");
    try { await api.post(`/me/interviews/${iv.interview_id}/reschedule-request`, { message: msg }); setAsk(false); setMsg(""); toast("Request sent to the hiring team"); onChange(); }
    catch (e) { setError(errMsg(e)); }
  }

  return (
    <div className="rounded-xl border border-primary/30 bg-primary-container/10 p-space-md flex flex-col gap-space-sm">
      <div className="flex items-center justify-between gap-space-sm flex-wrap">
        <span className="flex items-center gap-space-xs text-headline-sm"><Icon n="event" className="text-primary" />Interview</span>
        <span className={st.chip}>{st.label}</span>
      </div>
      <div className="text-body-md">{fullDateTime(iv.scheduled_at)} · {iv.duration_min} min</div>
      <div className="text-body-sm text-on-surface-variant flex flex-col gap-0.5">
        <span><b>{MODE_LABEL[iv.mode]}</b>{iv.mode === "online" && iv.meeting_link ? <> · <a className="text-primary hover:underline" href={iv.meeting_link} target="_blank" rel="noreferrer">Join link</a></> : iv.location ? ` · ${iv.location}` : ""}</span>
        {iv.interviewers && <span>With: {iv.interviewers}</span>}
        {iv.notes_to_candidate && <span>Notes: {iv.notes_to_candidate}</span>}
        {iv.candidate_response && iv.status === "reschedule_requested" && <span className="text-primary">Your message: “{iv.candidate_response}”</span>}
      </div>
      {iv.status !== "cancelled" && iv.status !== "completed" && (
        <div className="flex gap-space-sm flex-wrap">
          {iv.can_respond && <button className="btn-emerald" onClick={confirmIt}><Icon n="check" className="text-base" />Confirm</button>}
          {iv.status === "scheduled" && iv.can_respond && <button className="btn-outline" onClick={() => setAsk(true)}><Icon n="schedule" className="text-base" />Request another time</button>}
          <button className="btn-ghost" onClick={() => downloadIcs(iv, title)}><Icon n="calendar_add_on" className="text-sm" />Add to calendar</button>
        </div>
      )}
      <Modal open={ask} onClose={() => setAsk(false)} title="Request another time"
        footer={<><button className="btn-secondary" onClick={() => setAsk(false)}>Cancel</button><button className="btn-primary" onClick={request} disabled={!msg.trim()}>Send request</button></>}>
        <label className="flex flex-col gap-1">
          <span className="label">Which times suit you?</span>
          <textarea className="input h-28 py-space-xs" maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)}
            placeholder="e.g. I'm available any afternoon next week, or Sunday morning." />
        </label>
        {error && <div className="mt-space-sm"><ErrorBox msg={error} /></div>}
      </Modal>
    </div>
  );
}
