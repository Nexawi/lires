import type { H2HRow } from "./levelDetail";
import { cls } from "../lib/format";
import { SeriesMark } from "../ui";

/** Key facts for each compared candidate in one table; the best value in each row is marked (not when it's tied). */
export function HeadToHead({ rows, names }: { rows: H2HRow[]; names: string[] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label="Head to head" className="w-full border-collapse text-base">
        <thead><tr className="border-b border-line">
          <th scope="col" className="h-10 pr-3 text-left text-xs font-medium text-ink-3">Measure</th>
          {names.map((n, i) => <th key={n + i} scope="col" className="h-10 px-3 text-right text-sm font-medium">
            <span className="inline-flex max-w-[180px] items-center gap-1.5"><SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={10} /><span className="truncate" title={n}>{n}</span></span></th>)}
        </tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.label} className="border-b border-line last:border-0">
            <th scope="row" className="h-10 whitespace-nowrap pr-3 text-left font-normal text-ink-2">{r.label}</th>
            {r.values.map((v, i) => <td key={i} className={cls("num h-10 px-3 text-right", r.best === i && "font-semibold")}>
              <span className={cls(r.best === i && "rounded-control bg-accent-soft px-1.5 py-0.5")}>{v}</span>
              {r.best === i && <span className="sr-only"> (best)</span>}</td>)}
          </tr>
        ))}</tbody>
      </table>
      <p className="mt-2 text-sm text-ink-3">Highlighted: the best in the row. No highlight when the best is shared or the row isn't ranked.</p>
    </div>
  );
}
