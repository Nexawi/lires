import { signed } from "../Levels";
import { scale } from "./common";

const W = 480, LBL = 130, ROW = 24, PAD = 46;

/** Each row's difference from a reference, drawn left (below) or right (above) of a zero line. */
export function DivergingBars({ label, rows, unit = "points" }: { label: string; rows: { label: string; diff: number }[]; unit?: string }) {
  const lim = Math.max(10, Math.ceil(Math.max(...rows.map((r) => Math.abs(r.diff)), 0) / 5) * 5);
  const x = scale(-lim, lim, LBL + PAD, W - PAD);
  const H = rows.length * ROW + 18;
  const summary = `${label}, in ${unit} above or below: ` + rows.map((r) => `${r.label} ${signed(r.diff)}`).join("; ") + ".";
  return (
    <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[640px] overflow-visible">
      {rows.map((r, i) => {
        const y = i * ROW + 4, x0 = x(0), x1 = x(r.diff);
        return <g key={r.label}>
          <text x={LBL} y={y + 13} textAnchor="end" className="fill-ink text-[12px]">{r.label.length > 20 ? `${r.label.slice(0, 19)}…` : r.label}</text>
          <rect x={Math.min(x0, x1)} y={y + 3} width={Math.max(2, Math.abs(x1 - x0))} height={ROW - 10} rx={3} className={r.diff < 0 ? "fill-flag-low" : "fill-accent"}>
            <title>{`${r.label}: ${signed(r.diff)} ${unit}`}</title></rect>
          <text x={r.diff < 0 ? x1 - 5 : x1 + 5} y={y + 13} textAnchor={r.diff < 0 ? "end" : "start"} className="num fill-ink-2 text-[11px]">{signed(r.diff)}</text>
        </g>;
      })}
      <line x1={x(0)} x2={x(0)} y1={0} y2={rows.length * ROW + 4} className="stroke-ink-3" strokeWidth={1} />
      <text x={x(-lim)} y={H - 2} className="fill-ink-3 text-[10px]">Below</text>
      <text x={x(lim)} y={H - 2} textAnchor="end" className="fill-ink-3 text-[10px]">Above</text>
    </svg>
  );
}
