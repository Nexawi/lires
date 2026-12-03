import { fmt } from "../../lib/format";
import { Key, Legend, scale } from "./common";

type Bin = { from: number; to: number; count: number; mine: boolean };
const W = 480, H = 150, L = 8, R = 8, T = 26, B = 22;

/** How many of the job's applicants scored in each band of ten points, with this candidate's band in the accent. */
export function Histogram({ label, bins, threshold }: { label: string; bins: Bin[]; threshold?: number | null }) {
  const x = scale(0, 100, L, W - R);
  const max = Math.max(1, ...bins.map((b) => b.count));
  const y = scale(0, max, H - B, T);
  const total = bins.reduce((n, b) => n + b.count, 0);
  const mine = bins.find((b) => b.mine);
  const summary = `${label}: ${total} scored applicants in bands of ten points.` +
    (mine ? ` This candidate's band, ${mine.from}–${mine.to}, holds ${mine.count} of them.` : "") +
    (threshold != null ? ` Pass mark ${fmt(threshold)}.` : "");
  return (
    <figure>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[640px] overflow-visible">
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="stroke-line-strong" strokeWidth={1} />
        {bins.map((b) => {
          const x0 = x(b.from) + 1, w = x(b.to) - x(b.from) - 2, top = y(b.count);
          return <g key={b.from}>
            {b.count > 0 && <rect x={x0} y={top} width={w} height={H - B - top} rx={3} className={b.mine ? "fill-accent" : "fill-band"}>
              <title>{`${b.from}–${b.to}: ${b.count} applicant${b.count === 1 ? "" : "s"}${b.mine ? " (this candidate's band)" : ""}`}</title></rect>}
            {b.mine && <text x={x0 + w / 2} y={top - 6} textAnchor="middle" className="fill-ink text-[11px] font-semibold">{b.count}</text>}
          </g>;
        })}
        {threshold != null && <g>
          <line x1={x(threshold)} x2={x(threshold)} y1={T - 8} y2={H - B} className="stroke-ink-2" strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={x(threshold) + 4} y={T - 10} className="fill-ink-2 text-[11px]">Pass mark {fmt(threshold)}</text>
        </g>}
        {[0, 20, 40, 60, 80, 100].map((t) => <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="num fill-ink-3 text-[10px]">{t}</text>)}
      </svg>
      <Legend>
        <Key mark={<rect x="1" y="3" width="12" height="9" rx="2" className="fill-accent" />}>This candidate's band</Key>
        <Key mark={<rect x="1" y="3" width="12" height="9" rx="2" className="fill-band" />}>Other applicants</Key>
        {threshold != null && <Key mark={<line x1="7" x2="7" y1="1" y2="13" className="stroke-ink-2" strokeWidth="1.5" strokeDasharray="3 2" />}>Pass mark</Key>}
      </Legend>
    </figure>
  );
}
