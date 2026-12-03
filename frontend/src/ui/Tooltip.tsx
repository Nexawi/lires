import { ReactNode, useId, useState } from "react";

/** Text tooltip on hover and keyboard focus. */
export function Tooltip({ content, children, className = "relative inline-flex" }: { content: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={className} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} aria-describedby={open ? id : undefined}>
      {children}
      {open && (
        <span role="tooltip" id={id}
          className="pointer-events-none absolute bottom-full left-1/2 z-[95] mb-2 w-max max-w-[280px] -translate-x-1/2 rounded-control bg-ink px-2.5 py-1.5 text-sm text-surface shadow-overlay">
          {content}
        </span>
      )}
    </span>
  );
}
