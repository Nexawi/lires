/** A candidate against three reference levels: the job's applicants, the company (all jobs) and the market for the role. */
import type { Benchmark } from "../api/types";
import { cls, fmt } from "../lib/format";
import { ordinal } from "../lib/stats";
import { SeriesMark } from "../ui";

export type Level = { key: "job" | "company" | "market"; label: string; short: string; value: number | null; note: string };
const clamp = (x: number) => Math.max(0, Math.min(100, x));

export const signed = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), d)}`;

export function levelsOf(b: Benchmark | undefined): Level[] {
  if (!b) return [];
  return [
    { key: "job", label: "Applicants for this job", short: "J", value: b.local?.batch_avg ?? null, note: `average of ${b.local?.batch_size ?? 0}` },
    { key: "company", label: "Your company, all jobs", short: "C", value: b.organizational?.org_avg ?? null,
      note: `average of ${b.organizational?.population ?? 0}` + (b.organizational?.percentile != null ? ` · ${ordinal(Math.round(b.organizational.percentile))} percentile` : "") },
    { key: "market", label: "Market for this role", short: "M", value: b.market?.median_suitability ?? null, note: b.market?.source ? `median · ${b.market.source}` : "median" },
  ];
}

const TICK: Record<Level["key"], string> = { job: "bg-ink-3", company: "bg-median", market: "bg-accent" };

function Track({ score, levels, mark }: { score: number | null; levels: Level[]; mark: React.ReactNode }) {
  return (
    <span className="relative block h-[30px]">
      <span className="absolute inset-x-0 top-[19px] h-1.5 -translate-y-1/2 rounded-full bg-track" />
      {levels.map((l) => l.value != null && (
        <span key={l.key} className="absolute -translate-x-1/2 text-center" style={{ left: `${clamp(l.value)}%`, top: 0 }}>
          <span className="block text-[10px] font-semibold leading-3 text-ink-3">{l.short}</span>
          <span className={cls("mx-auto mt-0.5 block h-3.5 w-[2px]", TICK[l.key])} />
        </span>
      ))}
      {score != null && <span className="absolute top-[19px] -translate-x-1/2 -translate-y-1/2" style={{ left: `${clamp(score)}%` }}>{mark}</span>}
    </span>
  );
}

/** One person: a row per level with the reference value and the difference. */
export function LevelRows({ score, levels, salaryDeltaPct }: { score: number | null; levels: Level[]; salaryDeltaPct?: number | null }) {
  return (
    <div className="flex flex-col gap-3">
      <span role="img" aria-label={`Score ${fmt(score)} against ` + levels.map((l) => `${l.label} ${fmt(l.value)}`).join(", ")}>
        <Track score={score} levels={levels} mark={<span className="block h-3.5 w-3.5 rounded-full border-2 border-surface bg-accent" />} />
      </span>
      <dl className="grid grid-cols-[18px_minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-1.5 text-base">
        {levels.map((l) => <div key={l.key} className="contents">
          <dt className="text-[11px] font-semibold text-ink-3">{l.short}</dt>
          <dd className="min-w-0"><span className="block truncate">{l.label}</span><span className="block truncate text-sm text-ink-3">{l.note}</span></dd>
          <dd className="num text-ink-2">{fmt(l.value)}</dd>
          <dd className={cls("num w-14 text-right font-medium", score != null && l.value != null && score < l.value ? "text-flag-low" : "text-ink")}>
            {score == null || l.value == null ? "—" : signed(score - l.value)}</dd>
        </div>)}
        {salaryDeltaPct != null && <div className="contents">
          <dt />
          <dd className="text-ink-2">Salary against the market median</dd><dd />
          <dd className="num w-14 text-right font-medium">{signed(salaryDeltaPct, 0)}%</dd>
        </div>}
      </dl>
    </div>
  );
}

/** Several people on one scale, each row with the same three reference ticks. */
export function LevelsChart({ rows }: { rows: { id: number; name: string; seriesIndex: 1 | 2 | 3 | 4; score: number | null; levels: Level[] }[] }) {
  const legend = rows[0]?.levels ?? [];
  return (
    <div>
      <ul className="flex flex-col divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[minmax(0,200px)_minmax(0,1fr)_56px] items-center gap-5 py-2">
            <span className="flex min-w-0 items-center gap-2"><SeriesMark index={r.seriesIndex} size={11} /><span className="truncate" title={r.name}>{r.name}</span></span>
            <span role="img" aria-label={`${r.name} ${fmt(r.score)}; ` + r.levels.map((l) => `${l.label} ${fmt(l.value)}`).join(", ")}>
              <Track score={r.score} levels={r.levels} mark={<SeriesMark index={r.seriesIndex} size={14} />} />
            </span>
            <span className="num text-right font-semibold">{fmt(r.score)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-3">
        {legend.map((l) => <span key={l.key}><span className="font-semibold">{l.short}</span> {l.label} ({l.key === "market" ? "median" : "average"} {fmt(l.value)})</span>)}
      </p>
    </div>
  );
}
