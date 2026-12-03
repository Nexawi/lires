import { SeriesMark } from "../ui";
import type { SeriesIndex } from "./transforms";

type Pt = { id: number; score: number; highlighted: boolean; seriesIndex?: SeriesIndex };
const clamp = (x: number) => Math.max(0, Math.min(100, x));

/** Every applicant as a dot on 0–100, stacked where scores coincide; the pool's middle half shaded, the median ticked,
 * and the compared candidates drawn with their series shape. */
export function PoolStrip({ points, stats, names }: {
  points: Pt[]; stats: { p25: number; median: number; p75: number } | null; names: Record<number, string>;
}) {
  const stack: Record<number, number> = {};
  const dots = points.filter((p) => !p.highlighted).map((p) => {
    const b = Math.round(p.score / 2);
    stack[b] = (stack[b] ?? 0) + 1;
    return { ...p, row: stack[b] - 1 };
  });
  const rows = Math.max(1, ...Object.values(stack));
  const h = Math.max(56, 24 + rows * 9);
  const marked = points.filter((p) => p.highlighted).sort((a, b) => a.score - b.score);
  // value labels: a label within 6 points of the previous one on its line moves to the next line
  const lastOnLine: number[] = [];
  const line = new Map<number, number>();
  for (const m of marked) {
    let l = 0;
    while (lastOnLine[l] !== undefined && m.score - lastOnLine[l] < 6) l++;
    lastOnLine[l] = m.score;
    line.set(m.id, l);
  }
  const labelRows = Math.max(1, lastOnLine.length);
  const desc = `${points.length} applicants` + (stats ? `, middle half ${stats.p25} to ${stats.p75}, median ${stats.median}` : ", too few for a range")
    + marked.map((m) => `. ${names[m.id] ?? "Candidate"} ${m.score}`).join("");
  return (
    <div role="img" aria-label={desc}>
      <div className="relative" style={{ height: h + 8 + labelRows * 16 }}>
        <div className="absolute inset-x-0" style={{ top: labelRows * 16 + 2, height: h }}>
          {stats && <div data-band className="absolute inset-y-0 rounded-[3px] bg-band" style={{ left: `${stats.p25}%`, width: `${stats.p75 - stats.p25}%` }} />}
          {stats && <div className="absolute inset-y-[-4px] w-[2px] -translate-x-1/2 bg-median" style={{ left: `${stats.median}%` }} />}
          {dots.map((d) => <span key={d.id} className="absolute h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-ink-3/60"
            style={{ left: `${clamp(d.score)}%`, bottom: 6 + d.row * 9 }} />)}
          {marked.map((m) => (
            <span key={m.id} className="absolute -translate-x-1/2" style={{ left: `${clamp(m.score)}%`, top: h / 2 - 7 }}>
              <SeriesMark index={m.seriesIndex!} size={14} />
            </span>
          ))}
        </div>
        {marked.map((m) => (
          <span key={m.id} className="num absolute -translate-x-1/2 whitespace-nowrap text-xs text-ink-2"
            style={{ left: `${clamp(m.score)}%`, top: line.get(m.id)! * 16 }}>{m.score}</span>
        ))}
      </div>
      <div className="relative mt-1 h-4 border-t border-line text-xs text-ink-3">
        {[0, 25, 50, 75, 100].map((t) => <span key={t} className="num absolute top-1 -translate-x-1/2" style={{ left: `${t}%` }}>{t}</span>)}
      </div>
    </div>
  );
}
