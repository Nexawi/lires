import { useEffect, useState } from "react";
import { api, errMsg } from "../../api/client";
import type { Company } from "../../api/types";
import { PageHeader } from "../../components/Shell";
import { Empty, Icon, Loading, Segmented, useToast } from "../../components/ui";
import { date } from "../../lib/format";

type F = "pending" | "approved" | "suspended" | "all";
const CHIP = { pending: "chip-amber", approved: "chip-emerald", suspended: "chip-crimson" } as const;

export default function CompaniesPage() {
  const toast = useToast();
  const [items, setItems] = useState<Company[] | null>(null);
  const [filter, setFilter] = useState<F>("pending");

  const load = () => api.get(`/admin/companies${filter === "all" ? "" : `?status=${filter}`}`).then((r) => setItems(r.data.items));
  useEffect(() => { setItems(null); load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(c: Company, action: "approve" | "suspend") {
    if (action === "suspend" && !confirm(`Suspend ${c.name}? Its staff can no longer sign in and its jobs leave the job board.`)) return;
    try { await api.post(`/admin/companies/${c.company_id}/${action}`); toast(`${c.name} ${action === "approve" ? "approved" : "suspended"}`); load(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  return (
    <div className="px-gutter mt-space-md flex flex-col gap-space-md">
      <PageHeader eyebrow={<span>Platform administration</span>} title="Companies"
        actions={<Segmented value={filter} onChange={setFilter} options={[
          { v: "pending", label: "Awaiting approval" }, { v: "approved", label: "Approved" },
          { v: "suspended", label: "Suspended" }, { v: "all", label: "All" }]} />} />
      {!items ? <Loading /> : items.length === 0 ? <Empty icon="domain" title="No companies here" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-space-md">
          {items.map((c) => (
            <div key={c.company_id} className="card flex flex-col gap-space-sm">
              <div className="flex items-start justify-between gap-space-sm">
                <div>
                  <h3 className="text-headline-sm">{c.name}</h3>
                  <p className="font-mono text-label-sm text-on-surface-variant">{[c.industry, c.location, c.size].filter(Boolean).join(" · ") || "—"}</p>
                </div>
                <span className={CHIP[c.status]}>{c.status}</span>
              </div>
              {c.description && <p className="text-body-sm text-on-surface-variant line-clamp-3">{c.description}</p>}
              <div className="font-mono text-label-sm text-on-surface-variant flex flex-col gap-0.5">
                {c.managers?.map((m) => <span key={m.email}>{m.name} · {m.email} {m.email_verified ? "✓ verified" : "· unverified"}</span>)}
                {c.website && <a className="text-primary hover:underline" href={c.website} target="_blank" rel="noreferrer">{c.website}</a>}
                <span>{c.staff_count} staff · {c.job_count} jobs ({c.open_jobs} open) · registered {date(c.created_at)}</span>
              </div>
              <div className="flex gap-space-sm mt-auto pt-space-sm">
                {c.status !== "approved" && <button className="btn-emerald" onClick={() => act(c, "approve")}><Icon n="verified" className="text-base" />Approve</button>}
                {c.status !== "suspended" && <button className="btn-outline" onClick={() => act(c, "suspend")}><Icon n="block" className="text-base" />Suspend</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
