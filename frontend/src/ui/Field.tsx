import { forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useId } from "react";
import { cls } from "../lib/format";

/** Full width unless the caller sets a width class. */
const width = (className?: string) => (/(^|\s)w-/.test(className ?? "") ? "" : "w-full");
const control = "rounded-control border bg-surface px-3 text-base text-ink placeholder:text-ink-3 " +
  "transition-colors focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 disabled:bg-surface-2 disabled:text-ink-3";

export function Field({ label, hint, error, children, id }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string, describedBy?: string) => ReactNode; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const desc = error ? `${fid}-err` : hint ? `${fid}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fid} className="text-sm font-medium text-ink">{label}</label>
      {children(fid, desc)}
      {error ? <p id={`${fid}-err`} className="text-sm text-critical">{error}</p>
        : hint ? <p id={`${fid}-hint`} className="text-sm text-ink-3">{hint}</p> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined}
      className={cls(control, width(className), "h-9", invalid ? "border-critical" : "border-line-strong", className)} {...rest} />;
  });

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return <select ref={ref} className={cls(control, width(className), "h-9 pr-8 cursor-pointer border-line-strong", className)} {...rest}>{children}</select>;
  });

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, ...rest }, ref) {
    return <textarea ref={ref} aria-invalid={invalid || undefined}
      className={cls(control, width(className), "py-2 min-h-[96px]", invalid ? "border-critical" : "border-line-strong", className)} {...rest} />;
  });
