import { cls } from "../lib/format";

/** Material Symbols (outlined), one consistent stroke family across the app. */
export const Icon = ({ n, className = "", fill = false, label }: { n: string; className?: string; fill?: boolean; label?: string }) =>
  label
    ? <span className={cls("ms", fill && "ms-fill", className)} role="img" aria-label={label}>{n}</span>
    : <span className={cls("ms", fill && "ms-fill", className)} aria-hidden>{n}</span>;
