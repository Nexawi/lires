import { ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cls } from "../lib/format";
import { IconButton } from "./Button";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

/** Shared focus handling for overlays: focus moves in, Tab stays inside, Esc closes, focus returns to the opener. */
export function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // callers pass a new onClose on every render; reading it through a ref keeps focus where the person is typing
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); opener?.focus?.(); };
  }, [open]);
  return ref;
}

/** Right-side panel for details that should not take the user away from the list they are working in. */
export function Panel({ open, onClose, title, width = 480, children, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; width?: 480 | 640; children: ReactNode; footer?: ReactNode;
}) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex justify-end">
      <div className="absolute inset-0 bg-ink/25 dark:bg-black/45" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}
        className={cls("relative flex h-full flex-col border-l border-line bg-surface shadow-overlay outline-none",
          "motion-safe:animate-[panelIn_.22s_cubic-bezier(.16,1,.3,1)]")}
        style={{ width: `min(${width}px, 100vw)` }}>
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
          <h2 className="truncate text-md font-semibold" title={typeof title === "string" ? title : undefined}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}
