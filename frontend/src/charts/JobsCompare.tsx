import { Link } from "react-router-dom";
import { cls, fmt } from "../lib/format";

export type JobRow = { job_id: number; code: string; title: string; applicants: number; avg_score: number | null; top_score: number | null;
  recommended: number; pool: { n: number; p25: number; median: number; p75: number } | null };
const clamp = (x: number) => Math.max(0, Math.min(100, x));

/** Every job on one 0–100 scale: the middle half of its applicants shaded, the median ticked, the best score ringed. */
export function JobsCompare({ rows, current }: { rows: JobRow[]; current?: number | null }) {
  return (
    <div>
      <div className="mb-2 grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_64px_64px] gap-4 text-xs font-medium text-ink-3">
        <span>Job</span><span>Scores of its applicants (0–100)</span><span className="text-right">Average</span><span className="text-right">At pass mark</span>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {rows.map((j) => (
          <li key={j.job_id} className={cls("grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_64px_64px] items-center gap-4 py-2.5", current === j.job_id && "-mx-2 rounded-control bg-accent-soft px-2")}>
            <span className="min-w-0"><Link to="/leaderboard" className="block truncate text-base hover:text-accent" title={j.title}>{j.title}</Link>
              <span className="num text-sm text-ink-3">{j.applicants} applicants</span></span>
            <span role="img" className="relative block h-[16px]" aria-label={`${j.title}: ` + (j.pool ? `middle half ${fmt(j.pool.p25)}–${fmt(j.pool.p75)}, median ${fmt(j.pool.median)}` : "too few scored applicants for a range")
              + (j.top_score != null ? `, best ${fmt(j.top_score)}` : "")}>
              <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-track" />
              {j.pool && <span className="absolute top-1/2 h-2 -translate-y-1/2 rounded-[3px] bg-band" style={{ left: `${clamp(j.pool.p25)}%`, width: `${clamp(j.pool.p75) - clamp(j.pool.p25)}%` }} />}
              {j.pool && <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-median" style={{ left: `${clamp(j.pool.median)}%` }} />}
              {j.top_score != null && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface" style={{ left: `${clamp(j.top_score)}%` }} />}
            </span>
            <span className="num text-right">{fmt(j.avg_score)}</span>
            <span className="num text-right">{j.recommended}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-3">Shaded: the middle half of each job's applicants. Tick: median. Ring: best score.</p>
    </div>
  );
}
