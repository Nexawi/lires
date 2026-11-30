import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { OutboxEmail } from "../../api/types";
import { PageHeader } from "../../components/Shell";
import { Empty, Icon, Loading, Modal } from "../../components/ui";
import { dateTime } from "../../lib/format";

const CHIP = { sent: "chip-emerald", logged: "chip-indigo", queued: "chip-neutral", failed: "chip-crimson" } as const;

/** Every email LIRES sent — or, without SMTP configured, would have sent ("logged"). Used to demo delivery. */
export default function OutboxPage() {
  const [items, setItems] = useState<OutboxEmail[] | null>(null);
  const [open, setOpen] = useState<OutboxEmail | null>(null);
  const load = () => api.get("/admin/outbox?limit=300").then((r) => setItems(r.data.items));
  useEffect(() => { load(); }, []);

  return (
    <div className="px-gutter mt-space-md flex flex-col gap-space-md">
      <PageHeader eyebrow={<span>Platform administration</span>} title="Email Outbox"
        chips={<span className="chip-neutral">“logged” = SMTP not configured, kept here instead of sent</span>}
        actions={<button className="btn-outline" onClick={load}><Icon n="refresh" className="text-base" />Refresh</button>} />
      {!items ? <Loading /> : items.length === 0 ? <Empty icon="mail" title="No emails yet" /> : (
        <div className="card p-0 overflow-x-auto">
          <table className="w-full text-body-sm">
            <thead><tr className="text-left label border-b border-white/5">
              <th className="p-space-sm">When</th><th className="p-space-sm">To</th><th className="p-space-sm">Subject</th>
              <th className="p-space-sm">Status</th></tr></thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.email_id} className="border-b border-white/5 hover:bg-white/5 cursor-pointer" onClick={() => setOpen(e)}>
                  <td className="p-space-sm font-mono text-label-md whitespace-nowrap">{dateTime(e.created_at)}</td>
                  <td className="p-space-sm">{e.to_email}</td>
                  <td className="p-space-sm">{e.subject} {e.has_ics && <span className="chip-neutral ml-1">📅 .ics</span>}</td>
                  <td className="p-space-sm"><span className={CHIP[e.status]}>{e.status}</span>{e.error && <span className="ml-1 text-error font-mono text-label-sm">{e.error}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject || ""} wide>
        {open && <div className="flex flex-col gap-space-sm">
          <p className="font-mono text-label-md text-on-surface-variant">To {open.to_email} · {dateTime(open.created_at)} · {open.status}</p>
          <pre className="whitespace-pre-wrap break-words text-body-sm bg-[#111827] p-space-md rounded-lg">{open.body_text}</pre>
        </div>}
      </Modal>
    </div>
  );
}
