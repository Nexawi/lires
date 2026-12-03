import { ReactNode } from "react";
import { Icon } from "./Icon";
import { Button } from "./Button";

export function PageHeader({ title, summary, actions }: { title: ReactNode; summary?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {summary && <p className="mt-1 text-base text-ink-2">{summary}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon = "inbox", title, hint, action }: { icon?: string; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center">
      <Icon n={icon} className="text-[28px] text-ink-3" />
      <p className="text-md font-medium text-ink">{title}</p>
      {hint && <p className="max-w-md text-base text-ink-2">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-panel border border-critical/30 bg-critical-soft px-4 py-3 text-base text-ink">
      <Icon n="error" className="mt-0.5 text-[20px] text-critical" />
      <div className="flex-1"><p className="font-medium">This couldn't be loaded</p><p className="text-ink-2">{message}</p></div>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** A titled region of a page (replaces cards: a rule and a heading, not a box inside a box). */
export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className} aria-label={title}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-md font-semibold text-ink">{title}</h2>
        {aside && <div className="text-sm text-ink-2">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** A form-level problem, announced to screen readers. */
export function FormAlert({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-control border border-critical/30 bg-critical-soft px-3 py-2 text-base text-ink">
      <Icon n="error" className="mt-0.5 text-[18px] text-critical" />{message}
    </p>
  );
}
