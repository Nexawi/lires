import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { AppNotification } from "../api/types";
import { Button, EmptyState, ErrorState, PageHeader, Segmented, SkeletonText } from "../ui";

const dayKey = (iso: string) => new Date(iso).toDateString();
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function NotificationsPage() {
  const nav = useNavigate();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const q = useApi<{ items: AppNotification[] }>(keys.notifications(200, filter), `/notifications?limit=200${filter === "unread" ? "&unread=1" : ""}`);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  async function open(n: AppNotification) {
    if (!n.read) { await api.post("/notifications/read", { ids: [n.notification_id] }); refresh(); }
    if (n.link) nav(n.link);
  }
  const groups: { key: string; label: string; items: AppNotification[] }[] = [];
  for (const n of q.data?.items ?? []) {
    const k = dayKey(n.created_at);
    const g = groups[groups.length - 1];
    if (g?.key === k) g.items.push(n); else groups.push({ key: k, label: dayLabel(n.created_at), items: [n] });
  }

  return (
    <div className="max-w-[860px]">
      <PageHeader title="Notifications"
        actions={<>
          <Segmented label="Show" value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "unread", label: "Unread" }]} />
          <Button variant="ghost" icon="done_all" onClick={() => api.post("/notifications/read", { all: true }).then(refresh)}>Mark all read</Button>
        </>} />
      {q.isError ? <ErrorState message="Notifications couldn't be loaded." onRetry={() => q.refetch()} />
        : q.isPending ? <div aria-busy="true" className="flex flex-col gap-6 rounded-panel border border-line bg-surface p-5"><span role="status" className="sr-only">Loading</span>
          {[0, 1, 2].map((i) => <SkeletonText key={i} lines={2} />)}</div>
        : groups.length === 0 ? <div className="rounded-panel border border-line bg-surface"><EmptyState icon="notifications_off" title={filter === "unread" ? "Nothing unread" : "No notifications yet"} /></div>
        : <div className="flex flex-col gap-8">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`d-${g.key}`}>
              <h2 id={`d-${g.key}`} className="mb-2 text-sm font-medium text-ink-3">{g.label}</h2>
              <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
                {g.items.map((n) => (
                  <li key={n.notification_id}>
                    <button type="button" onClick={() => open(n)} className="grid w-full grid-cols-[12px_minmax(0,1fr)_auto] gap-3 px-5 py-3 text-left hover:bg-surface-2">
                      <span className="pt-2">{!n.read && <span data-unread aria-label="Unread" className="block h-2 w-2 rounded-full bg-accent" />}</span>
                      <span className="min-w-0">
                        <span className={n.read ? "block text-base" : "block text-base font-semibold"}>{n.title}</span>
                        {n.body && <span className="block whitespace-pre-line text-sm text-ink-2">{n.body}</span>}
                      </span>
                      <span className="num pt-0.5 text-sm text-ink-3">{time(n.created_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>}
    </div>
  );
}
