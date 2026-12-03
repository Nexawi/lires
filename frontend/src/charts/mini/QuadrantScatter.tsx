import { signed } from "../Levels";
import { fmt } from "../../lib/format";
import { scale } from "./common";

type P = { label: string; x: number; y: number };
const W = 480, H = 260, L = 34, R = 12, T = 14, B = 30;

/** Skills by how common they are in the market (across) and how far this candidate is above or below the market (up/down). */
export function QuadrantScatter({ label, points }: { label: string; points: P[] }) {
  const lim = Math.max(10, Math.ceil(Math.max(...points.map((p) => Math.abs(p.y)), 0) / 5) * 5);
  const x = scale(0, 100, L, W - R), y = scale(-lim, lim, H - B, T);
  const summary = `${label}: across, how common the skill is in the market; up, how far this candidate is above the market. ` +
    points.map((p) => `${p.label}: ${fmt(p.x, 0)}% of the market, ${signed(p.y)}`).join("; ") + ".";
  const spots = placeLabels(points.map((p) => ({ label: p.label, cx: x(p.x), cy: y(p.y) })), [L, T, W - R, H - B]);
  const corner = "fill-ink-3 text-[10px] font-medium";
  return (
    <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[640px] overflow-visible">
      <rect x={L} y={T} width={W - L - R} height={H - T - B} className="fill-none stroke-line" />
      <line x1={x(50)} x2={x(50)} y1={T} y2={H - B} className="stroke-line" />
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="stroke-ink-3" />
      <text x={L + 6} y={T + 12} className={corner}>Rare and strong</text>
      <text x={W - R - 6} y={T + 12} textAnchor="end" className={corner}>Common and strong</text>
      <text x={L + 6} y={H - B - 6} className={corner}>Rare, below market</text>
      <text x={W - R - 6} y={H - B - 6} textAnchor="end" className={corner}>Common, below market</text>
      {points.map((p, i) => {
        const cx = x(p.x), cy = y(p.y);
        return <g key={p.label}>
          <circle cx={cx} cy={cy} r={5.5} className={p.y < 0 ? "fill-flag-low stroke-surface" : "fill-accent stroke-surface"} strokeWidth={2}>
            <title>{`${p.label}: listed by ${fmt(p.x, 0)}% of the market; ${signed(p.y)} against the market`}</title></circle>
          {spots[i] && <text x={spots[i]!.x} y={spots[i]!.y} textAnchor={spots[i]!.anchor} className="fill-ink text-[11px]">{p.label}</text>}
        </g>;
      })}
      {[0, 50, 100].map((t) => <text key={t} x={x(t)} y={H - B + 14} textAnchor="middle" className="num fill-ink-3 text-[10px]">{t}%</text>)}
      <text x={W - R} y={H - 2} textAnchor="end" className="fill-ink-3 text-[10px]">Share of market profiles listing the skill</text>
      {[-lim, 0, lim].map((t) => <text key={t} x={L - 6} y={y(t) + 3} textAnchor="end" className="num fill-ink-3 text-[10px]">{signed(t, 0)}</text>)}
    </svg>
  );
}

type Spot = { x: number; y: number; anchor: "start" | "end" | "middle" };
/** Direct labels that don't overlap each other or another dot: try right, left, above, below; skip the label (its
 * dot keeps its tooltip and the table has it) when none fits. Strongest differences are placed first. */
function placeLabels(pts: { label: string; cx: number; cy: number }[], [x0, y0, x1, y1]: number[]): (Spot | null)[] {
  const boxes: [number, number, number, number][] = pts.map((p) => [p.cx - 7, p.cy - 7, p.cx + 7, p.cy + 7]);
  const hit = (b: [number, number, number, number], skip: number) => b[0] < x0 || b[2] > x1 || b[1] < y0 || b[3] > y1 ||
    boxes.some((o, k) => k !== skip && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const order = pts.map((_, i) => i).sort((a, b) => Math.abs(pts[a].cy - (y0 + y1) / 2) < Math.abs(pts[b].cy - (y0 + y1) / 2) ? 1 : -1);
  const out: (Spot | null)[] = pts.map(() => null);
  for (const i of order) {
    const { cx, cy, label } = pts[i];
    const w = label.length * 6.1, h = 12;
    const tries: [Spot, [number, number, number, number]][] = [
      [{ x: cx + 9, y: cy + 4, anchor: "start" }, [cx + 8, cy - 7, cx + 9 + w, cy + 6]],
      [{ x: cx - 9, y: cy + 4, anchor: "end" }, [cx - 9 - w, cy - 7, cx - 8, cy + 6]],
      [{ x: cx, y: cy - 10, anchor: "middle" }, [cx - w / 2, cy - 10 - h + 2, cx + w / 2, cy - 8]],
      [{ x: cx, y: cy + 19, anchor: "middle" }, [cx - w / 2, cy + 8, cx + w / 2, cy + 8 + h]],
    ];
    for (const [spot, box] of tries) {
      if (!hit(box, -1)) { out[i] = spot; boxes.push(box); break; }
    }
  }
  return out;
}
