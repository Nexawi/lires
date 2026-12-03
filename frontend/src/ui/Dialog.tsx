import { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOverlay } from "./Panel";

/** For decisions that need protected focus (confirmations, short forms). Everything else uses Panel. */
export function Dialog({ open, onClose, title, children, footer, wide = false }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/30 dark:bg-black/55" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className="relative w-full rounded-panel border border-line bg-surface shadow-overlay outline-none"
        style={{ maxWidth: wide ? 720 : 480 }}>
        <h2 className="px-5 pt-5 text-md font-semibold">{title}</h2>
        <div className="px-5 py-4 text-base text-ink-2">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}
