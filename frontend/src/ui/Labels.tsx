import { cls } from "../lib/format";

/** Lab-style flags: only outliers get one. H = above the reference range, L = below, critical = needs attention. */
export function Flag({ kind, className }: { kind: "H" | "L" | "critical"; className?: string }) {
  const title = kind === "H" ? "Above range" : kind === "L" ? "Below range" : "Needs attention";
  return (
    <abbr title={title} aria-label={title}
      className={cls("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 text-[11px] font-semibold no-underline",
        kind === "H" ? "bg-accent-soft text-accent" : kind === "L" ? "bg-flag-low-soft text-flag-low" : "bg-critical-soft text-critical", className)}>
      {kind === "critical" ? "!" : kind}
    </abbr>
  );
}

const STATUS: Record<string, { label: string; tone: string }> = {
  received: { label: "Received", tone: "bg-surface-2 text-ink-2" },
  processing: { label: "Screening", tone: "bg-accent-soft text-accent" },
  evaluated: { label: "Evaluated", tone: "bg-surface-2 text-ink" },
  shortlisted: { label: "Shortlisted", tone: "bg-accent-soft text-accent" },
  interview: { label: "Interview", tone: "bg-accent-soft text-accent" },
  hold: { label: "On hold", tone: "bg-flag-low-soft text-flag-low" },
  hired: { label: "Hired", tone: "bg-positive-soft text-positive" },
  rejected: { label: "Not selected", tone: "bg-critical-soft text-critical" },
  withdrawn: { label: "Withdrawn", tone: "bg-surface-2 text-ink-3" },
  failed: { label: "Needs attention", tone: "bg-critical-soft text-critical" },
  open: { label: "Open", tone: "bg-positive-soft text-positive" },
  draft: { label: "Draft", tone: "bg-surface-2 text-ink-2" },
  closed: { label: "Closed", tone: "bg-surface-2 text-ink-3" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = STATUS[status] ?? { label: status.replace(/_/g, " "), tone: "bg-surface-2 text-ink-2" };
  return <span className={cls("inline-flex h-6 items-center whitespace-nowrap rounded-[4px] px-2 text-sm font-medium", s.tone)}>{label ?? s.label}</span>;
}

export function Truncate({ text, max = "100%", className }: { text: string; max?: string; className?: string }) {
  return <span title={text} className={cls("block truncate", className)} style={{ maxWidth: max }}>{text}</span>;
}
