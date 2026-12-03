import { fmt } from "../lib/format";

export type SkillRow = { skill: string; batch_avg: number; market_avg: number; delta: number };

/** Applicants' average strength per required skill against the market average (tick). */
export function SkillsMarket({ rows }: { rows: SkillRow[] }) {
  if (!rows.length) return <p className="text-base text-ink-2">No rubric skills to compare yet.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((s) => (
        <li key={s.skill} className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)_64px] items-center gap-4">
          <span className="truncate text-base" title={s.skill}>{s.skill}</span>
          <span role="img" aria-label={`${s.skill}: applicants ${fmt(s.batch_avg)}, market ${fmt(s.market_avg)}`} className="relative block h-[14px]">
            <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-track" />
            <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ink-3/70" style={{ width: `${Math.min(100, s.batch_avg)}%` }} />
            <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-median" style={{ left: `${Math.min(100, s.market_avg)}%` }} />
          </span>
          <span className="num text-right text-sm text-ink-2">{s.delta > 0 ? "+" : ""}{fmt(s.delta)}</span>
        </li>
      ))}
    </ul>
  );
}
