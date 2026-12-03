import type { CriterionLevels } from "../levelDetail";
import { signed } from "../Levels";
import { cls, fmt } from "../../lib/format";
import { clamp, Key, Legend } from "./common";

/** One bullet per criterion: this candidate's bar against the shaded middle half of the job's applicants and their average. */
export function BulletChart({ label, rows }: { label: string; rows: CriterionLevels[] }) {
  const summary = `${label}: ` + rows.map((r) => `${r.name} ${fmt(r.score)} against a job average of ${fmt(r.job)}`).join("; ") + ".";
  return (
    <figure>
      <div role="img" aria-label={summary} className="flex flex-col gap-2.5">
        {rows.map((r) => {
          const d = r.job != null ? r.score - r.job : null;
          return (
            <div key={r.name} className="grid grid-cols-[minmax(0,170px)_minmax(0,1fr)_88px] items-center gap-4" title={`${r.name}: ${fmt(r.score)}; job average ${fmt(r.job)}${r.jobBand ? `; middle half ${fmt(r.jobBand[0])}–${fmt(r.jobBand[1])}` : ""}`}>
              <span className="min-w-0"><span className="block truncate">{r.name}</span><span className="num block text-xs text-ink-3">weight {fmt(r.weight, 0)}%</span></span>
              <span className="relative block h-6">
                <span className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 rounded bg-track" />
                {r.jobBand && <span className="absolute top-1/2 h-4 -translate-y-1/2 bg-band" style={{ left: `${clamp(r.jobBand[0])}%`, width: `${clamp(r.jobBand[1]) - clamp(r.jobBand[0])}%` }} />}
                <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-r bg-accent" style={{ width: `${clamp(r.score)}%` }} />
                {r.job != null && <span className="absolute top-0 h-6 w-[2px] -translate-x-1/2 bg-ink" style={{ left: `${clamp(r.job)}%` }} />}
              </span>
              <span className="text-right"><span className="num font-semibold">{fmt(r.score)}</span>
                <span className={cls("num ml-2 text-sm", d != null && d < 0 ? "text-flag-low" : "text-ink-2")}>{d == null ? "—" : signed(Math.round(d * 10) / 10)}</span></span>
            </div>
          );
        })}
      </div>
      <Legend>
        <Key mark={<rect x="0" y="5" width="14" height="4" rx="1" className="fill-accent" />}>This candidate</Key>
        <Key mark={<rect x="0" y="2" width="14" height="10" className="fill-band" />}>Middle half of this job's applicants</Key>
        <Key mark={<rect x="6" y="0" width="2" height="14" className="fill-ink" />}>Job average</Key>
      </Legend>
    </figure>
  );
}
