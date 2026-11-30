import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { AppNotification } from "../api/types";
import { cls, dateTime } from "../lib/format";
import { Icon } from "./ui";

/** Header bell: unread count polled every 30 s while the tab is visible; dropdown with the latest 8. */
export function NotificationBell() {
  const nav = useNavigate();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const poll = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    api.get("/notifications/unread-count").then((r) => setUnread(r.data.unread)).catch(() => {});
  }, []);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", poll); };
  }, [poll]);

  useEffect(() => {
    if (!open) return;
    api.get("/notifications?limit=8").then((r) => { setItems(r.data.items); setUnread(r.data.unread); }).catch(() => {});
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  async function markAll() {
    const r = await api.post("/notifications/read", { all: true });
    setUnread(r.data.unread);
    setItems((xs) => xs.map((x) => ({ ...x, read: true })));
  }

  async function openItem(n: AppNotification) {
    if (!n.read) {
      const r = await api.post("/notifications/read", { ids: [n.notification_id] });
      setUnread(r.data.unread);
    }
    setOpen(false);
    if (n.link) nav(n.link);
  }

  return (
    <div className="relative" ref={box}>
      <button className="btn-icon relative" aria-label={`Notifications (${unread} unread)`} onClick={() => setOpen((v) => !v)}>
        <Icon n="notifications" className="text-lg" fill={unread > 0} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-white font-mono text-[10px] flex items-center justify-center">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[360px] max-w-[90vw] bg-[#1F2937] rounded-xl shadow-[0_10px_25px_-5px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.1)] z-[70]">
          <div className="flex items-center justify-between px-space-md py-space-sm border-b border-white/5">
            <span className="text-headline-sm">Notifications</span>
            <button className="btn-ghost" onClick={markAll} disabled={!unread}>Mark all read</button>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {items.length === 0 && <p className="p-space-md text-body-sm text-on-surface-variant">You're all caught up.</p>}
            {items.map((n) => (
              <button key={n.notification_id} onClick={() => openItem(n)}
                className={cls("w-full text-left px-space-md py-space-sm border-b border-white/5 hover:bg-white/5 flex gap-space-sm",
                  !n.read && "bg-primary-container/10")}>
                <span className={cls("mt-1.5 w-2 h-2 rounded-full flex-shrink-0", n.read ? "bg-transparent" : "bg-primary")} />
                <span className="min-w-0">
                  <span className="block text-body-sm text-on-surface font-semibold">{n.title}</span>
                  {n.body && <span className="block text-body-sm text-on-surface-variant line-clamp-2">{n.body}</span>}
                  <span className="block font-mono text-label-sm text-outline mt-0.5">{dateTime(n.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
          <button className="w-full py-space-sm font-mono text-label-md text-primary hover:bg-white/5 rounded-b-xl"
            onClick={() => { setOpen(false); nav("/notifications"); }}>View all</button>
        </div>
      )}
    </div>
  );
}
