import { RangeBar } from "../ui";
import type { criteriaMatrix } from "./transforms";

/** Small multiples: one reference-range row per criterion, every compared candidate as a series marker. */
export function CriteriaMultiples({ rows, names }: { rows: ReturnType<typeof criteriaMatrix>; names: Record<number, string> }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {rows.map((r) => (
        <li key={r.criterion} className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] items-center gap-6 py-3 first:pt-0 last:pb-0">
          <span className="min-w-0"><span className="block truncate text-base" title={r.criterion}>{r.criterion}</span>
            <span className="num text-sm text-ink-3">weight {r.weight}%</span></span>
          <RangeBar mode="pool" size="md" label={r.criterion} value={null} band={r.band} median={r.median} hideValue
            series={r.values.map((v) => ({ value: v.value, seriesIndex: v.seriesIndex, label: names[v.id] ?? "Candidate" }))} />
        </li>
      ))}
    </ul>
  );
}
