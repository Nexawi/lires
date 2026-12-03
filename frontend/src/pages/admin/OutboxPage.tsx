import { useState } from "react";
import { keys } from "../../api/keys";
import { useApi } from "../../api/query";
import type { OutboxEmail } from "../../api/types";
import { dateTime } from "../../lib/format";
import { Button, type Column, EmptyState, ErrorState, PageHeader, Panel, StatusBadge, Table, Truncate } from "../../ui";

const TONE = { sent: "hired", logged: "evaluated", queued: "received", failed: "failed" } as const;
const LABEL = { sent: "Sent", logged: "Kept here", queued: "Queued", failed: "Failed" } as const;

/** Every email LIRES sent, or (without SMTP set up) would have sent: "Kept here". */
export default function OutboxPage() {
  const q = useApi<{ items: OutboxEmail[] }>(keys.admin.outbox(), "/admin/outbox?limit=300");
  const [open, setOpen] = useState<OutboxEmail | null>(null);
  const columns: Column<OutboxEmail>[] = [
    { id: "to", header: "To", cell: (e) => <Truncate text={e.to_email} max="240px" /> },
    { id: "subject", header: "Subject", cell: (e) => <span className="flex min-w-0 items-center gap-2"><Truncate text={e.subject} max="380px" />
      {e.has_ics && <span className="whitespace-nowrap text-sm text-ink-3">+ calendar file</span>}</span> },
    { id: "status", header: "Status", cell: (e) => <StatusBadge status={TONE[e.status]} label={LABEL[e.status]} /> },
    { id: "at", header: "Sent at", align: "right", cell: (e) => <span className="whitespace-nowrap">{dateTime(e.created_at)}</span> },
  ];
  return (
    <>
      <PageHeader title="Email outbox" summary="“Kept here” means email sending isn't set up, so the message was stored instead of sent."
        actions={<Button variant="ghost" icon="refresh" onClick={() => q.refetch()}>Refresh</Button>} />
      {q.isError ? <ErrorState message="The outbox couldn't be loaded." onRetry={() => q.refetch()} /> : (
        <Table columns={columns} rows={q.data?.items ?? []} rowKey={(e) => e.email_id} loading={q.isPending} caption="Emails"
          selectedKey={open?.email_id ?? null} onRowClick={setOpen} empty={<EmptyState icon="mail" title="No emails yet" />} />
      )}
      <Panel open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ""} width={640}>
        {open && <>
          <dl className="mb-5 grid grid-cols-[80px_1fr] gap-y-1 text-sm">
            <dt className="text-ink-3">To</dt><dd className="break-all">{open.to_email}</dd>
            <dt className="text-ink-3">When</dt><dd className="num">{dateTime(open.created_at)}</dd>
            <dt className="text-ink-3">Status</dt><dd>{LABEL[open.status]}{open.error ? `: ${open.error}` : ""}</dd>
          </dl>
          <pre className="whitespace-pre-wrap break-words rounded-control bg-surface-2 p-4 font-sans text-base">{open.body_text}</pre>
        </>}
      </Panel>
    </>
  );
}
