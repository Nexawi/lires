import { useState } from "react";
import { api, errMsg } from "../../api/client";
import { keys } from "../../api/keys";
import { queryClient, useApi } from "../../api/query";
import type { Company } from "../../api/types";
import { date } from "../../lib/format";
import { Button, type Column, Dialog, EmptyState, ErrorState, PageHeader, Segmented, StatusBadge, Table, Truncate, useToast } from "../../ui";

type F = "pending" | "approved" | "suspended" | "all";
const TONE = { pending: "hold", approved: "hired", suspended: "rejected" } as const;
const LABEL = { pending: "Waiting for approval", approved: "Approved", suspended: "Suspended" } as const;
type Act = { c: Company; action: "approve" | "suspend" };

export default function CompaniesPage() {
  const toast = useToast();
  const [filter, setFilter] = useState<F>("pending");
  const q = useApi<{ items: Company[] }>(keys.admin.companies(filter), `/admin/companies${filter === "all" ? "" : `?status=${filter}`}`);
  const [ask, setAsk] = useState<Act | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!ask) return;
    setBusy(true);
    try {
      await api.post(`/admin/companies/${ask.c.company_id}/${ask.action}`, undefined);
      toast(`${ask.c.name} ${ask.action === "approve" ? "approved" : "suspended"}`);
      setAsk(null); queryClient.invalidateQueries({ queryKey: ["admin", "companies"] });
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); }
  }

  const columns: Column<Company>[] = [
    { id: "name", header: "Company", cell: (c) => (
      <div className="min-w-0 py-1.5"><Truncate text={c.name} className="font-medium" max="260px" />
        <Truncate text={[c.industry, c.location, c.size].filter(Boolean).join(" · ") || "—"} className="text-sm text-ink-3" max="260px" /></div>) },
    { id: "mgr", header: "Manager", hideBelow: 1024, cell: (c) => {
      const m = c.managers?.[0];
      return m ? <div className="min-w-0"><Truncate text={m.name} max="240px" /><Truncate text={m.email + (m.email_verified ? "" : " · email not verified")} className="text-sm text-ink-3" max="240px" /></div> : "—";
    } },
    { id: "use", header: "Staff / jobs", align: "right", hideBelow: 1440, cell: (c) => `${c.staff_count} / ${c.job_count}` },
    { id: "reg", header: "Registered", align: "right", hideBelow: 1280, cell: (c) => date(c.created_at) },
    { id: "status", header: "Status", cell: (c) => <StatusBadge status={TONE[c.status]} label={LABEL[c.status]} /> },
    { id: "act", header: <span className="sr-only">Actions</span>, align: "right", cell: (c) => (
      <div className="flex justify-end gap-1">
        {c.status !== "approved" && <Button size="sm" aria-label={`Approve ${c.name}`} onClick={() => setAsk({ c, action: "approve" })}>Approve</Button>}
        {c.status !== "suspended" && <Button size="sm" variant="ghost" aria-label={`Suspend ${c.name}`} onClick={() => setAsk({ c, action: "suspend" })}>Suspend</Button>}
      </div>) },
  ];

  return (
    <>
      <PageHeader title="Companies" summary="Companies must be approved before they can publish jobs."
        actions={<Segmented label="Show" value={filter} onChange={setFilter} options={[
          { v: "pending", label: "Waiting" }, { v: "approved", label: "Approved" }, { v: "suspended", label: "Suspended" }, { v: "all", label: "All" }]} />} />
      {q.isError ? <ErrorState message="Companies couldn't be loaded." onRetry={() => q.refetch()} /> : (
        <Table columns={columns} rows={q.data?.items ?? []} rowKey={(c) => c.company_id} loading={q.isPending} caption="Companies"
          empty={<EmptyState icon="domain" title={filter === "pending" ? "No companies are waiting" : "No companies here"} />} />
      )}
      <Dialog open={!!ask} onClose={() => setAsk(null)} title={ask ? `${ask.action === "approve" ? "Approve" : "Suspend"} ${ask.c.name}?` : ""}
        footer={<><Button onClick={() => setAsk(null)}>Cancel</Button>
          <Button variant={ask?.action === "suspend" ? "danger" : "primary"} busy={busy} onClick={confirm}>{ask?.action === "approve" ? "Approve" : "Suspend"}</Button></>}>
        <p>{ask?.action === "approve" ? "Its managers can publish jobs and receive applications straight away."
          : "Its staff can no longer sign in and its jobs leave the job board. You can approve it again later."}</p>
        {ask?.c.website && <p className="mt-2 text-sm text-ink-2">Website: <a className="text-accent hover:underline" href={ask.c.website} target="_blank" rel="noreferrer">{ask.c.website}</a></p>}
      </Dialog>
    </>
  );
}
