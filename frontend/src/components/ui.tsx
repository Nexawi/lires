import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { cls, fmt, scoreTone } from "../lib/format";

export const Icon = ({ n, className = "", fill = false }: { n: string; className?: string; fill?: boolean }) => (
  <span className={cls("ms", fill && "ms-fill", className)} aria-hidden>{n}</span>
);

export const Spinner = ({ className = "" }: { className?: string }) => (
  <Icon n="progress_activity" className={cls("animate-spin text-primary", className)} />
);

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-space-sm py-24 text-on-surface-variant font-mono text-label-md">
      <Spinner className="text-xl" /> {label}
    </div>
  );
}

export function Empty({ icon = "inbox", title, hint, action }: { icon?: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-space-sm py-16 px-space-md">
      <div className="w-12 h-12 rounded-xl bg-surface-container-high flex items-center justify-center">
        <Icon n={icon} className="text-2xl text-outline" />
      </div>
      <p className="text-headline-sm text-on-surface">{title}</p>
      {hint && <p className="text-body-sm text-on-surface-variant max-w-md">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="flex items-start gap-space-sm p-space-md rounded-lg bg-error-container/20 border border-error/20 text-error text-body-sm">
      <Icon n="error" className="text-base mt-0.5" /> <span>{msg}</span>
    </div>
  );
}

export function ScoreBar({ value, threshold = 75, className = "h-1.5" }: { value: number | null | undefined; threshold?: number; className?: string }) {
  const t = scoreTone(value, threshold);
  return (
    <div className={cls("w-full rounded-full bg-surface-container-lowest overflow-hidden", className)}>
      <div className={cls("h-full rounded-full transition-all duration-500", t.bar)} style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }} />
    </div>
  );
}

export function Kpi({ label, icon, tone = "text-primary", value, unit, foot, footRight, bar, barTone = "bg-primary" }: {
  label: string; icon: string; tone?: string; value: ReactNode; unit?: string; foot?: ReactNode; footRight?: ReactNode;
  bar?: number; barTone?: string;
}) {
  return (
    <div className="bg-surface-container-low rounded-xl p-space-md flex flex-col justify-between shadow-sm relative overflow-hidden group min-h-[150px]">
      <div className={cls("absolute -right-4 -top-4 w-24 h-24 rounded-full blur-xl opacity-10 group-hover:opacity-20 transition-all", tone.replace("text-", "bg-"))} />
      <div className="flex items-center justify-between">
        <span className="label">{label}</span>
        <Icon n={icon} className={cls("text-xl", tone)} />
      </div>
      <div className="mt-space-md">
        <div className="flex items-baseline gap-space-xs">
          <span className="text-headline-xl font-bold text-on-surface">{value}</span>
          {unit && <span className="font-mono text-label-md text-outline">{unit}</span>}
        </div>
        {bar !== undefined && (
          <div className="bar-track mt-space-xs"><div className={cls("h-1.5 rounded-full", barTone)} style={{ width: `${Math.min(100, bar)}%` }} /></div>
        )}
      </div>
      {(foot || footRight) && (
        <div className="mt-space-sm flex items-center justify-between font-mono text-label-sm text-on-surface-variant gap-2">
          <span>{foot}</span><span>{footRight}</span>
        </div>
      )}
    </div>
  );
}

export function SectionTitle({ icon, tone = "text-primary", title, sub, right }: { icon: string; tone?: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
      <div>
        <div className="flex items-center gap-space-xs">
          <Icon n={icon} className={cls("text-lg", tone)} />
          <h2 className="text-headline-sm text-on-surface">{title}</h2>
        </div>
        {sub && <p className="text-body-sm text-on-surface-variant mt-0.5">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide = false, footer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-space-md bg-black/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()}
        className={cls("w-full max-h-[90vh] flex flex-col bg-[#1F2937] rounded-2xl shadow-[0_10px_25px_-5px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.1)]", wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="flex items-center justify-between px-space-lg py-space-md border-b border-white/5">
          <h3 className="text-headline-sm text-on-surface">{title}</h3>
          <button className="btn-icon" onClick={onClose} aria-label="Close"><Icon n="close" className="text-base" /></button>
        </div>
        <div className="p-space-lg overflow-y-auto">{children}</div>
        {footer && <div className="px-space-lg py-space-md border-t border-white/5 flex justify-end gap-space-sm">{footer}</div>}
      </div>
    </div>
  );
}

export function Avatar({ text, tone = "bg-primary-container text-on-primary-container", size = "w-10 h-10", badge }: { text: string; tone?: string; size?: string; badge?: string }) {
  return (
    <div className="relative flex-shrink-0">
      <div className={cls(size, tone, "rounded-full flex items-center justify-center text-headline-sm font-bold")}>{text}</div>
      {badge && <span className="absolute -bottom-1 -right-1 px-1 rounded bg-surface-container-lowest text-primary font-mono uppercase font-bold text-[9px]">{badge}</span>}
    </div>
  );
}

export const ScoreText = ({ v, threshold = 75, className = "text-label-lg" }: { v: number | null | undefined; threshold?: number; className?: string }) =>
  <span className={cls("font-mono font-bold", scoreTone(v, threshold).text, className)}>{fmt(v)}</span>;

// ---------------- Toasts ----------------
type Toast = { id: number; msg: string; tone: "ok" | "err" | "info" };
const ToastCtx = createContext<(msg: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4200);
  }, []);
  useEffect(() => {
    const h = (e: Event) => push(String((e as CustomEvent).detail), "err");
    window.addEventListener("lires:error", h);
    return () => window.removeEventListener("lires:error", h);
  }, [push]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-6 right-6 z-[90] flex flex-col gap-space-sm">
        {items.map((t) => (
          <div key={t.id} className="flex items-center gap-space-sm bg-surface-container-highest text-on-surface px-space-md py-space-sm rounded-lg shadow-xl max-w-sm animate-[fadeIn_.2s]">
            <Icon n={t.tone === "err" ? "error" : t.tone === "info" ? "info" : "check_circle"}
              className={cls("text-lg", t.tone === "err" ? "text-error" : t.tone === "info" ? "text-primary" : "text-secondary")} />
            <span className="text-body-sm">{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex p-1 rounded-full bg-[#0F172A]">
      {options.map((o) => (
        <button key={o.v} onClick={() => onChange(o.v)}
          className={cls("px-space-md py-1 rounded-full font-mono text-label-md transition-colors",
            value === o.v ? "bg-[#1E293B] text-on-surface shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]" : "text-on-surface-variant hover:text-on-surface")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
