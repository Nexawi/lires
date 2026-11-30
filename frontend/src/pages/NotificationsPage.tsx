import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { AppNotification } from "../api/types";
import { Empty, Icon, Loading, Segmented } from "../components/ui";
import { cls, dateTime } from "../lib/format";

export default function NotificationsPage() {
  const nav = useNavigate();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const load = () => api.get(`/notifications?limit=200${filter === "unread" ? "&unread=1" : ""}`).then((r) => setItems(r.data.items));
  useEffect(() => { load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(n: AppNotification) {
    if (!n.read) await api.post("/notifications/read", { ids: [n.notification_id] });
    if (n.link) nav(n.link); else load();
  }

  return (
    <div className="px-gutter max-w-4xl mx-auto mt-space-md flex flex-col gap-space-md">
      <div className="flex items-center justify-between flex-wrap gap-space-sm">
        <h1 className="text-headline-lg">Notifications</h1>
        <div className="flex items-center gap-space-sm">
          <Segmented value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "unread", label: "Unread" }]} />
          <button className="btn-outline" onClick={() => api.post("/notifications/read", { all: true }).then(load)}>
            <Icon n="done_all" className="text-base" />Mark all read
          </button>
        </div>
      </div>
      {!items ? <Loading /> : items.length === 0 ? <Empty icon="notifications_off" title="No notifications" /> : (
        <div className="card p-0 overflow-hidden">
          {items.map((n) => (
            <button key={n.notification_id} onClick={() => open(n)}
              className={cls("w-full text-left px-space-lg py-space-md border-b border-white/5 hover:bg-white/5 flex gap-space-md",
                !n.read && "bg-primary-container/10")}>
              <span className={cls("mt-2 w-2 h-2 rounded-full flex-shrink-0", n.read ? "bg-transparent" : "bg-primary")} />
              <span className="flex-1 min-w-0">
                <span className="block text-body-md font-semibold">{n.title}</span>
                {n.body && <span className="block text-body-sm text-on-surface-variant whitespace-pre-line">{n.body}</span>}
              </span>
              <span className="font-mono text-label-sm text-outline whitespace-nowrap">{dateTime(n.created_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
