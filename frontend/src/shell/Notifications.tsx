import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import type { AppNotification } from "../api/types";
import { cls, dateTime } from "../lib/format";
import { Button, Panel, SkeletonText, useToast } from "../ui";

/** Unread count, polled every 30 s (only while the window is visible: TanStack pauses in the background). */
export function useUnread(): number {
  const q = useApi<{ unread: number }>(keys.unread(), "/notifications/unread-count", { refetchInterval: 30_000 });
  return q.data?.unread ?? 0;
}

type List = { items: AppNotification[]; unread?: number };

/** Mark notifications read (some, or "all"). The lists and the badge update at once; if the server refuses, they go
 * back and the person is told why, instead of the click silently doing nothing. */
export function useMarkRead() {
  const qc = useQueryClient();
  const toast = useToast();
  return async (ids: number[] | "all") => {
    const hit = (n: AppNotification) => ids === "all" || ids.includes(n.notification_id);
    const before = qc.getQueriesData<List | { unread: number }>({ queryKey: ["notifications"] });
    const lists = before.map(([, d]) => d).filter((d): d is List => !!d && "items" in d);
    const newlyRead = ids === "all" ? Infinity
      : new Set(lists.flatMap((l) => l.items.filter((n) => !n.read && hit(n)).map((n) => n.notification_id))).size || ids.length;
    const less = (u: number) => (newlyRead === Infinity ? 0 : Math.max(0, u - newlyRead));
    qc.setQueriesData<List | { unread: number }>({ queryKey: ["notifications"] }, (d) => {
      if (!d) return d;
      if ("items" in d) return { ...d, items: d.items.map((n) => (hit(n) ? { ...n, read: true } : n)), unread: d.unread === undefined ? undefined : less(d.unread) };
      return { unread: less(d.unread) };
    });
    try {
      const r = await api.post<{ unread: number }>("/notifications/read", ids === "all" ? { all: true } : { ids });
      qc.setQueryData(keys.unread(), { unread: r.data.unread });
    } catch (e) {
      before.forEach(([k, d]) => qc.setQueryData(k, d));
      toast(`Couldn't mark as read: ${errMsg(e)}`, "err");
      return;
    }
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };
}

export function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const markRead = useMarkRead();
  const q = useApi<{ items: AppNotification[]; unread: number }>(keys.notifications(8), "/notifications?limit=8", { enabled: open });

  const markAll = () => markRead("all");
  async function openItem(n: AppNotification) {
    if (!n.read) markRead([n.notification_id]);
    onClose();
    if (n.link) nav(n.link);
  }

  return (
    <Panel open={open} onClose={onClose} title="Notifications"
      footer={<><Button variant="ghost" onClick={markAll} disabled={!q.data?.items.some((n) => !n.read)}>Mark all read</Button>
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
