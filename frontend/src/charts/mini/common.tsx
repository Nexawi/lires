/** Shared pieces of the hand-drawn comparison charts (no chart library, so the pages that use them stay light). */
import { ReactNode } from "react";

export const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
/** Scale a value in [d0, d1] to [r0, r1]. */
export const scale = (d0: number, d1: number, r0: number, r1: number) => (v: number) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);

/** A legend entry: the same mark the chart draws, then the words. Identity is never colour alone. */
export function Key({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">{mark}</svg>{children}</span>;
}
export function Legend({ children }: { children: ReactNode }) {
  return <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">{children}</p>;
}
