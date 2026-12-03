import { KeyboardEvent } from "react";
import { cls } from "../lib/format";

/** In-page tabs (page sections). Arrow keys move between tabs. */
export function Tabs<T extends string>({ value, onChange, tabs, label }: {
  value: T; onChange: (v: T) => void; tabs: { id: T; label: string; count?: number }[]; label: string;
}) {
  const move = (e: KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    onChange(tabs[(i + d + tabs.length) % tabs.length].id);
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-5 border-b border-line">
      {tabs.map((t, i) => {
        const on = t.id === value;
        return (
          <button key={t.id} role="tab" type="button" aria-selected={on} tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)} onKeyDown={(e) => move(e, i)}
            className={cls("-mb-px h-10 border-b-2 text-base font-medium transition-colors",
              on ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink")}>
            {t.label}{t.count !== undefined && <span className="num ml-1.5 text-sm text-ink-3">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Small option switch (filters). */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-control border border-line-strong bg-surface p-0.5">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={cls("h-7 rounded-[4px] px-3 text-sm font-medium transition-colors",
            value === o.v ? "bg-accent-soft text-accent" : "text-ink-2 hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
