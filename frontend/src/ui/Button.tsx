import { ButtonHTMLAttributes, forwardRef } from "react";
import { cls } from "../lib/format";
import { Icon } from "./Icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink hover:bg-accent/90 border border-accent",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-surface-2",
  ghost: "bg-transparent text-ink-2 border border-transparent hover:bg-surface-2 hover:text-ink",
  danger: "bg-surface text-critical border border-critical/40 hover:bg-critical-soft",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant; size?: "sm" | "md"; busy?: boolean; icon?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", busy = false, icon, className, children, disabled, type = "button", ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cls("inline-flex items-center justify-center gap-1.5 rounded-control font-medium whitespace-nowrap",
        "transition-colors disabled:opacity-55 disabled:cursor-not-allowed",
        size === "sm" ? "h-8 px-2.5 text-sm" : "h-9 px-3.5 text-base", VARIANT[variant], className)} {...rest}>
      {busy
        ? <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-r-transparent animate-spin motion-reduce:animate-none" aria-hidden />
        : icon && <Icon n={icon} className={size === "sm" ? "text-[16px]" : "text-[18px]"} />}
      {children}
    </button>
  );
});

export const IconButton = ({ icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) => (
  <button type="button" aria-label={label} title={label}
    className={cls("inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors", className)}
    {...rest}>
    <Icon n={icon} className="text-[20px]" />
  </button>
);
