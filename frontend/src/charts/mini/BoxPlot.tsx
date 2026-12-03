import { fmt } from "../../lib/format";
import { Key, Legend, scale } from "./common";

export type BoxMarker = { key: "me" | "advanced" | "hired"; label: string; value: number | null; missing?: string };
const W = 480, H = 96, L = 10, R = 10;
const MARK: Record<BoxMarker["key"], (x: number, y: number) => JSX.Element> = {
  me: (x, y) => <circle cx={x} cy={y} r={6} className="fill-accent stroke-surface" strokeWidth={2} />,
  advanced: (x, y) => <path d={`M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}Z`} className="fill-series-2 stroke-surface" strokeWidth={2} />,
  hired: (x, y) => <path d={`M${x} ${y - 7}L${x + 7} ${y + 6}L${x - 7} ${y + 6}Z`} className="fill-series-4 stroke-surface" strokeWidth={2} />,
};

/** The company's scores as a box (middle half, median line) with this candidate and the people the company moved forward on it. */
export function BoxPlot({ label, stats, markers }: { label: string; stats: { p25: number; median: number; p75: number } | null; markers: BoxMarker[] }) {
  const x = scale(0, 100, L, W - R);
  const shown = markers.filter((m) => m.value != null);
  const summary = `${label}: ` + (stats ? `the middle half of the company's scores runs ${fmt(stats.p25)}–${fmt(stats.p75)}, median ${fmt(stats.median)}. ` : "too few scores for a range. ")
    + markers.map((m) => `${m.label} ${m.value != null ? fmt(m.value) : m.missing ?? "—"}`).join("; ") + ".";
  return (
    <figure>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[640px] overflow-visible">
        <line x1={L} x2={W - R} y1={40} y2={40} className="stroke-line-strong" strokeWidth={1} />
        {stats && <g><title>{`Middle half ${fmt(stats.p25)}–${fmt(stats.p75)}, median ${fmt(stats.median)}`}</title>
          <rect x={x(stats.p25)} y={22} width={x(stats.p75) - x(stats.p25)} height={36} rx={4} className="fill-band stroke-median" strokeWidth={1} />
          <line x1={x(stats.median)} x2={x(stats.median)} y1={22} y2={58} className="stroke-ink" strokeWidth={2} /></g>}
        {shown.map((m, i) => <g key={m.key}><title>{`${m.label}: ${fmt(m.value)}`}</title>{MARK[m.key](x(m.value!), 40 + (i - (shown.length - 1) / 2) * 0)}</g>)}
        {[0, 25, 50, 75, 100].map((t) => <text key={t} x={x(t)} y={H - 8} textAnchor="middle" className="num fill-ink-3 text-[10px]">{t}</text>)}
      </svg>
      <Legend>
        {stats && <Key mark={<><rect x="1" y="2" width="12" height="10" rx="2" className="fill-band stroke-median" /><line x1="7" x2="7" y1="2" y2="12" className="stroke-ink" strokeWidth="2" /></>}>Company middle half and median</Key>}
        {markers.map((m) => <Key key={m.key} mark={MARK[m.key](7, 7)}>{m.label}{" "}
          {m.value != null ? <span className="num font-medium text-ink">{fmt(m.value)}</span> : <span>{m.missing ?? "—"}</span>}</Key>)}
      </Legend>
    </figure>
  );
}
