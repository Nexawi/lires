import type { Interview } from "../api/types";

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s?: string | null) => (s || "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** "Add to calendar": a client-side .ics for an interview (same fields the invitation email carries). */
export function downloadIcs(iv: Interview, title: string) {
  const start = new Date(iv.scheduled_at);
  const end = new Date(start.getTime() + iv.duration_min * 60000);
  const where = iv.mode === "online" ? iv.meeting_link : iv.mode === "phone" ? `Phone ${iv.location || ""}` : iv.location;
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LIRES//Interview//EN", "BEGIN:VEVENT",
    `UID:interview-${iv.interview_id}@lires`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`, `LOCATION:${esc(where)}`, `DESCRIPTION:${esc(iv.notes_to_candidate)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url; a.download = `interview-${iv.interview_id}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fullDateTime = (iso: string) => new Date(iso).toLocaleString("en-GB", {
  weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

export const MODE_LABEL = { onsite: "On-site", online: "Online", phone: "Phone" } as const;
export const IV_STATUS: Record<string, { label: string; chip: string }> = {
  scheduled: { label: "Awaiting confirmation", chip: "chip-amber" },
  confirmed: { label: "Confirmed", chip: "chip-emerald" },
  reschedule_requested: { label: "New time requested", chip: "chip-indigo" },
  cancelled: { label: "Cancelled", chip: "chip-crimson" },
  completed: { label: "Completed", chip: "chip-neutral" },
};
