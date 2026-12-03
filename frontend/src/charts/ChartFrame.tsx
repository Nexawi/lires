import { ReactNode, useState } from "react";
import { Button, SkeletonChart } from "../ui";

/** A chart with its title and reading note, and the same numbers as a table for anyone who prefers (or needs) one. */
export function ChartFrame({ title, summary, table, children, loading = false, aside }: {
  title: string; summary?: ReactNode; table: ReactNode; children: ReactNode; loading?: boolean; aside?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-md font-semibold">{title}</h2>
          {summary && <p className="mt-0.5 max-w-[80ch] text-sm text-ink-2">{summary}</p>}
        </div>
        <div className="flex items-center gap-3">
          {aside}
          <Button size="sm" variant="ghost" icon={asTable ? "monitoring" : "table"} aria-pressed={asTable} disabled={loading}
            onClick={() => setAsTable(!asTable)}>{asTable ? "Show as chart" : "Show as table"}</Button>
        </div>
      </div>
      <div className="rounded-panel border border-line bg-surface p-5">
        {loading ? <SkeletonChart height={200} /> : asTable ? <div className="overflow-x-auto">{table}</div> : children}
      </div>
    </section>
  );
}

/** Plain table used by every chart's table view. */
export function DataTable({ head, rows, caption }: { head: string[]; rows: (string | number)[][]; caption: string }) {
  return (
    <table className="w-full border-collapse text-base">
      <caption className="sr-only">{caption}</caption>
      <thead><tr className="border-b border-line">{head.map((h, i) =>
        <th key={h} scope="col" className={`h-9 px-3 text-xs font-medium text-ink-3 ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => (
        <tr key={k} className="border-b border-line last:border-0">{r.map((v, i) =>
          <td key={i} className={`h-10 px-3 ${i ? "num text-right" : ""}`}>{v}</td>)}</tr>))}</tbody>
    </table>
  );
}
