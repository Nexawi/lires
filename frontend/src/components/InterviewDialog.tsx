import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import type { Interview } from "../api/types";
import { Button, Dialog, Field, FormAlert, Input, Select, Textarea, useToast } from "../ui";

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
      toast(existing ? "Interview moved. The candidate has been told." : "Interview scheduled. The invitation is on its way.");
      onDone(r.data.interview); onClose();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: k === "duration_min" ? Number(e.target.value) : e.target.value });

  return (
    <Dialog open={open} onClose={onClose} title={`${existing ? "Reschedule" : "Schedule"} interview${candidateName ? ` with ${candidateName}` : ""}`}
      footer={<><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon="send" busy={busy} onClick={save}>{existing ? "Reschedule and notify" : "Schedule and send invite"}</Button></>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date">{(id) => <Input id={id} type="date" value={f.date} onChange={set("date")} />}</Field>
          <Field label="Time (your time zone)">{(id) => <Input id={id} type="time" value={f.time} onChange={set("time")} />}</Field>
          <Field label="Length">{(id) => <Select id={id} value={f.duration_min} onChange={set("duration_min")}>
            {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</Select>}</Field>
        </div>
        <Field label="Format">{(id) => <Select id={id} value={f.mode} onChange={set("mode")}>
          <option value="onsite">On-site</option><option value="online">Online (video link)</option><option value="phone">Phone</option></Select>}</Field>
        {f.mode === "online"
          ? <Field label="Meeting link">{(id) => <Input id={id} value={f.meeting_link} onChange={set("meeting_link")} placeholder="https://teams.microsoft.com/…" />}</Field>
          : <Field label={f.mode === "phone" ? "Phone details (optional)" : "Location"}>{(id) =>
            <Input id={id} value={f.location} onChange={set("location")} placeholder={f.mode === "phone" ? "We'll call +973 …" : "Office address, floor, room"} />}</Field>}
        <Field label="Interviewers" hint="Shown to the candidate">{(id, d) => <Input id={id} aria-describedby={d} value={f.interviewers} onChange={set("interviewers")} />}</Field>
        <Field label="Notes for the candidate">{(id) =>
          <Textarea id={id} rows={3} value={f.notes_to_candidate} onChange={set("notes_to_candidate")} placeholder="What to bring, who to ask for at reception…" />}</Field>
        <p className="text-sm text-ink-3">The candidate gets an in-app invitation and an email with a calendar file, and can confirm or ask for another time.</p>
        {error && <FormAlert message={error} />}
      </div>
    </Dialog>
  );
}
