import { onsetIndex } from "../lib/stats";

/** A small trend line with the latest sharp change (more than ±50 % week on week) marked by a ring. */
export function Sparkline({ values, labels, label, width = 112, height = 32 }: {
  values: number[]; labels?: string[]; label: string; width?: number; height?: number;
}) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pad = 4;
  const x = (i: number) => pad + (i * (width - 2 * pad)) / (values.length - 1);
  const y = (v: number) => height - pad - (v / max) * (height - 2 * pad);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const on = onsetIndex(values);
  const last = values.length - 1;
  const desc = `${label}: ${values.join(", ")}` + (on !== null ? `. Sharp change at ${labels?.[on] ?? `point ${on + 1}`}` : "");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={desc} className="block overflow-visible">
      <polyline points={pts} fill="none" stroke="rgb(var(--ink-3))" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {on !== null && <circle data-onset cx={x(on)} cy={y(values[on])} r="4.5" fill="none" stroke="rgb(var(--accent))" strokeWidth="1.5" />}
      <circle cx={x(last)} cy={y(values[last])} r="2.5" fill="rgb(var(--ink))" />
    </svg>
  );
}
