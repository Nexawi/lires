import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import type { Interview } from "../api/types";
import { ErrorBox, Icon, Modal, Spinner, useToast } from "./ui";

/** Local date + time from the browser → ISO string with the browser's UTC offset (the API refuses naive times). */
export function toOffsetIso(dateStr: string, timeStr: string) {
  const d = new Date(`${dateStr}T${timeStr}:00`);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
  const mm = String(Math.abs(off) % 60).padStart(2, "0");
  return `${dateStr}T${timeStr}:00${sign}${hh}:${mm}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const localParts = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date(Date.now() + 2 * 86400000);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: iso ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : "10:00" };
};

/** Schedule (applicationId) or reschedule (existing) an interview. */
export function InterviewDialog({ open, onClose, applicationId, existing, candidateName, onDone }: {
  open: boolean; onClose: () => void; applicationId?: number; existing?: Interview | null; candidateName?: string;
  onDone: (saved: Interview) => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({ date: "", time: "", duration_min: 45, mode: "onsite", location: "", meeting_link: "", interviewers: "", notes_to_candidate: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const p = localParts(existing?.scheduled_at);
    setF({ date: p.date, time: p.time, duration_min: existing?.duration_min || 45, mode: existing?.mode || "onsite",
      location: existing?.location || "", meeting_link: existing?.meeting_link || "", interviewers: existing?.interviewers || "",
      notes_to_candidate: existing?.notes_to_candidate || "" });
    setError("");
  }, [open, existing, applicationId]);

  async function save() {
    setBusy(true); setError("");
    const { date, time, ...rest } = f;
    const body = { ...rest, scheduled_at: toOffsetIso(date, time) };
    try {
      const r = existing ? await api.put(`/interviews/${existing.interview_id}`, body)
        : await api.post(`/applications/${applicationId}/interviews`, body);
      toast(existing ? "Interview rescheduled — the candidate has been notified" : "Interview scheduled — invitation sent");
      onDone(r.data.interview); onClose();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: k === "duration_min" ? Number(e.target.value) : e.target.value });

  return (
    <Modal open={open} onClose={onClose} title={`${existing ? "Reschedule" : "Schedule"} interview${candidateName ? ` — ${candidateName}` : ""}`}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="send" />}{existing ? "Reschedule & notify" : "Schedule & send invite"}</button></>}>
      <div className="flex flex-col gap-space-sm">
        <div className="grid grid-cols-3 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Date</span><input className="input" type="date" value={f.date} onChange={set("date")} /></label>
          <label className="flex flex-col gap-1"><span className="label">Time (your local)</span><input className="input" type="time" value={f.time} onChange={set("time")} /></label>
          <label className="flex flex-col gap-1"><span className="label">Duration</span>
            <select className="input" value={f.duration_min} onChange={set("duration_min")}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
        </div>
        <label className="flex flex-col gap-1"><span className="label">Format</span>
          <select className="input" value={f.mode} onChange={set("mode")}><option value="onsite">On-site</option><option value="online">Online (video link)</option><option value="phone">Phone</option></select></label>
        {f.mode === "online"
          ? <label className="flex flex-col gap-1"><span className="label">Meeting link</span><input className="input" value={f.meeting_link} onChange={set("meeting_link")} placeholder="https://teams.microsoft.com/…" /></label>
          : <label className="flex flex-col gap-1"><span className="label">{f.mode === "phone" ? "Phone details (optional)" : "Location"}</span><input className="input" value={f.location} onChange={set("location")} placeholder={f.mode === "phone" ? "We'll call +973 …" : "Office address, floor, room"} /></label>}
        <label className="flex flex-col gap-1"><span className="label">Interviewers</span><input className="input" value={f.interviewers} onChange={set("interviewers")} placeholder="Names shown to the candidate" /></label>
        <label className="flex flex-col gap-1"><span className="label">Notes for the candidate</span>
          <textarea className="input h-20 py-space-xs" value={f.notes_to_candidate} onChange={set("notes_to_candidate")} placeholder="What to bring, who to ask for at reception…" /></label>
        <p className="font-mono text-label-sm text-outline">The candidate gets an in-app invitation and an email with a calendar file, and can confirm or ask for another time.</p>
        {error && <ErrorBox msg={error} />}
      </div>
    </Modal>
  );
}
