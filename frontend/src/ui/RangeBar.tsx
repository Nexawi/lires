/** The reference-range bar — LIRES's signature. A value on a 0–100 track, the applicant pool's middle half shaded as
 * the reference range, a median tick, and a lab-style H/L flag only when the value falls outside the range.
 * Candidate views use mode "threshold": the job's pass mark is the reference and no pool data is shown. */
import { cls } from "../lib/format";
import { ordinal, rangeFlag } from "../lib/stats";
import { Flag } from "./Labels";
import { Tooltip } from "./Tooltip";

type Series = { value: number | null; seriesIndex: 1 | 2 | 3 | 4; label: string };
const SHAPES = { 1: "circle", 2: "square", 3: "triangle", 4: "diamond" } as const;

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const fmt = (x: number) => (Math.round(x * 10) / 10).toString();

export function SeriesMark({ index, size = 10 }: { index: 1 | 2 | 3 | 4; size?: number }) {
  const shape = SHAPES[index];
  const fill = `rgb(var(--series-${index}))`;
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" data-shape={shape} aria-hidden className="block overflow-visible">
      {shape === "circle" && <circle cx="5" cy="5" r="4.2" fill={fill} stroke="rgb(var(--surface))" strokeWidth="1.4" />}
      {shape === "square" && <rect x="1" y="1" width="8" height="8" fill={fill} stroke="rgb(var(--surface))" strokeWidth="1.4" />}
      {shape === "triangle" && <path d="M5 0.6 9.6 9H0.4Z" fill={fill} stroke="rgb(var(--surface))" strokeWidth="1.2" strokeLinejoin="round" />}
      {shape === "diamond" && <path d="M5 0.3 9.7 5 5 9.7 0.3 5Z" fill={fill} stroke="rgb(var(--surface))" strokeWidth="1.2" strokeLinejoin="round" />}
    </svg>
  );
}

export function RangeBar({ mode, label, value, band = null, median = null, percentile, threshold = 75, size = "sm",
                           series, hideValue = false, className }: {
  mode: "pool" | "threshold"; label: string; value: number | null | undefined; band?: [number, number] | null;
  median?: number | null; percentile?: number; threshold?: number; size?: "sm" | "md"; series?: Series[];
  hideValue?: boolean; className?: string;
}) {
  const ref: [number, number] | null = mode === "threshold" ? [clamp(threshold), 100] : band;
  const flag = mode === "pool" ? rangeFlag(value, band) : null;
  const has = value !== null && value !== undefined;

  let name: string;
  if (series) name = `${label}: ` + series.map((x) => `${x.label} ${x.value === null ? "not scored" : fmt(x.value)}`).join(", ")
    + (mode === "pool" ? (band ? `; middle half of the pool ${fmt(band[0])}–${fmt(band[1])}` : "; too few applicants for a range") : "");
  else if (!has) name = `${label}: not scored yet`;
  else if (mode === "threshold") name = `${label} ${fmt(value)}, pass mark ${fmt(threshold)}`;
  else if (!band) name = `${label} ${fmt(value)}, too few applicants for a range`;
  else {
    const where = flag === "H" ? "above range" : flag === "L" ? "below range" : "within range";
    name = `${label} ${fmt(value)}, ${where} ${fmt(band[0])}–${fmt(band[1])}` + (percentile !== undefined ? `, ${ordinal(percentile)} percentile` : "");
  }
  const h = size === "md" ? 8 : 6;

  const track = (
    <div className="relative w-full" style={{ height: size === "md" ? 18 : 14 }}>
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full bg-track" style={{ height: h }} />
      {ref && <div data-band className="absolute top-1/2 -translate-y-1/2 rounded-[3px] bg-band"
        style={{ left: `${clamp(ref[0])}%`, width: `${clamp(ref[1]) - clamp(ref[0])}%`, height: h }} />}
      {mode === "pool" && median !== null && median !== undefined && band &&
        <div className="absolute top-1/2 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-median" style={{ left: `${clamp(median)}%`, height: h + 6 }} />}
      {has && !series && <div data-marker className={cls("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface",
        flag === "H" ? "bg-accent" : flag === "L" ? "bg-flag-low" : "bg-ink")}
        style={{ left: `${clamp(value)}%`, width: size === "md" ? 14 : 12, height: size === "md" ? 14 : 12 }} />}
      {series?.map((s) => s.value !== null && (
        <div key={s.seriesIndex} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${clamp(s.value)}%` }}>
          <SeriesMark index={s.seriesIndex} size={size === "md" ? 12 : 10} />
        </div>
      ))}
    </div>
  );

  return (
    <div data-mode={mode} className={cls("flex min-w-0 items-center gap-2.5", className)}>
      {!hideValue && (
        <span className={cls("num shrink-0 text-right font-semibold", size === "md" ? "w-10 text-lg" : "w-8 text-base", !has && "sr-only")}>
          {has ? fmt(value) : ""}
        </span>
      )}
      <Tooltip className="relative block min-w-[96px] flex-1" content={<span>{name}{series && <>{series.map((s) => <span key={s.seriesIndex} className="block">{s.label}: {s.value ?? "—"}</span>)}</>}</span>}>
        <span tabIndex={0} aria-label={name} role="img" className="relative block w-full rounded-[3px] outline-offset-4">
          {track}
          {!has && !series && <span className="absolute inset-y-0 left-0 flex items-center rounded-[3px] bg-surface pr-2 text-sm text-ink-3">Not scored yet</span>}
        </span>
      </Tooltip>
      {/* fixed flag column: every row's track keeps the same width, so positions compare down a list */}
      {mode === "pool" && !series && <span className="flex w-[22px] shrink-0 justify-end">{flag && <Flag kind={flag} />}</span>}
      {mode === "pool" && has && !band && !series && <span className="sr-only">Too few applicants for a range</span>}
    </div>
  );
}
