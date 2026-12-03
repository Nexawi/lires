import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import type { AppNotification } from "../api/types";
import { cls, dateTime } from "../lib/format";
import { Button, Panel, SkeletonText } from "../ui";

/** Unread count, polled every 30 s (only while the window is visible: TanStack pauses in the background). */
export function useUnread(): number {
  const q = useApi<{ unread: number }>(keys.unread(), "/notifications/unread-count", { refetchInterval: 30_000 });
  return q.data?.unread ?? 0;
}

export function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi<{ items: AppNotification[]; unread: number }>(keys.notifications(8), "/notifications?limit=8", { enabled: open });
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });

  async function markAll() { await api.post("/notifications/read", { all: true }); refresh(); }
  async function openItem(n: AppNotification) {
    if (!n.read) { await api.post("/notifications/read", { ids: [n.notification_id] }); refresh(); }
    onClose();
    if (n.link) nav(n.link);
  }

  return (
    <Panel open={open} onClose={onClose} title="Notifications"
      footer={<><Button variant="ghost" onClick={markAll} disabled={!q.data?.unread}>Mark all read</Button>
        <Button onClick={() => { onClose(); nav("/notifications"); }}>View all</Button></>}>
      {q.isPending ? <SkeletonText lines={6} />
        : !q.data?.items.length ? <p className="text-base text-ink-2">You're all caught up.</p>
        : <ul className="-mx-5 divide-y divide-line">
          {q.data.items.map((n) => (
            <li key={n.notification_id}>
              <button type="button" onClick={() => openItem(n)} className="flex w-full gap-3 px-5 py-3 text-left hover:bg-surface-2">
                <span className={cls("mt-2 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-hidden />
                <span className="min-w-0">
                  <span className={cls("block text-base", !n.read && "font-semibold")}>{n.title}</span>
                  {n.body && <span className="block text-sm text-ink-2 line-clamp-2">{n.body}</span>}
                  <span className="num mt-0.5 block text-xs text-ink-3">{dateTime(n.created_at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>}
    </Panel>
  );
}
