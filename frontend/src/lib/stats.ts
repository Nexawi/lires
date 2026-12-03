/** Pool statistics behind the reference-range bar: the middle half of the applicant pool is the "normal range". */
export type PoolStats = { n: number; p25: number; median: number; p75: number };

const MIN_POOL = 4;

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)) * 10) / 10;
}

/** Quartiles (linear interpolation) of the scored values; null when fewer than 4 values can form a range. */
export function poolStats(values: (number | null | undefined)[]): PoolStats | null {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < MIN_POOL) return null;
  return { n: v.length, p25: quantile(v, 0.25), median: quantile(v, 0.5), p75: quantile(v, 0.75) };
}

/** Share of the pool at or below the value, 0–100. */
export function percentile(value: number, values: (number | null | undefined)[]): number {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (!v.length) return 0;
  return Math.round((100 * v.filter((x) => x <= value).length) / v.length);
}

export function rangeFlag(value: number | null | undefined, band: [number, number] | null | undefined): "H" | "L" | null {
  if (value === null || value === undefined || !band) return null;
  if (value > band[1]) return "H";
  if (value < band[0]) return "L";
  return null;
}

export function ordinal(n: number): string {
  const s = n % 100;
  if (s >= 11 && s <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** The latest point whose value changed by more than half against the point before it (an onset worth marking). */
export function onsetIndex(values: number[]): number | null {
  for (let i = values.length - 1; i >= 1; i--) {
    if (Math.abs(values[i] - values[i - 1]) / Math.max(values[i - 1], 1) > 0.5) return i;
  }
  return null;
}
