import { KeyboardEvent, ReactNode } from "react";
import { cls } from "../lib/format";
import { Icon } from "./Icon";
import { SkeletonRow } from "./Skeleton";

export type Column<T> = {
  id: string; header: ReactNode; cell: (r: T) => ReactNode; sortable?: boolean; align?: "left" | "right";
  width?: string; hideBelow?: number;
};
export type SortState = { id: string; dir: "asc" | "desc" };

const hideClass = (px?: number) => (px === undefined ? "" : px >= 1440 ? "hidden min-[1440px]:table-cell" : px >= 1280 ? "hidden xl:table-cell" : px >= 1024 ? "hidden lg:table-cell" : "hidden md:table-cell");

export function Table<T>({ columns, rows, rowKey, sort, onSort, onRowClick, empty, loading = false, skeletonRows = 6, selectedKey, caption }: {
  columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string | number; sort?: SortState; onSort?: (s: SortState) => void;
  onRowClick?: (r: T) => void; empty: ReactNode; loading?: boolean; skeletonRows?: number; selectedKey?: string | number | null;
  caption?: string;
}) {
  const key = (e: KeyboardEvent, r: T) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick?.(r); } };
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface">
      {loading && <span role="status" className="sr-only">Loading</span>}
      <table className="w-full border-collapse text-base">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line bg-surface-2">
            {columns.map((c) => {
              const active = sort?.id === c.id;
              return (
                <th key={c.id} scope="col" style={{ width: c.width }}
                  aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined}
                  className={cls("h-9 px-4 text-xs font-medium text-ink-3 whitespace-nowrap", c.align === "right" ? "text-right" : "text-left", hideClass(c.hideBelow))}>
                  {c.sortable && onSort ? (
                    <button type="button" onClick={() => onSort({ id: c.id, dir: active && sort!.dir === "desc" ? "asc" : "desc" })}
                      className={cls("inline-flex items-center gap-1 hover:text-ink", active && "text-ink")}>
                      {c.header}
                      <Icon n={active ? (sort!.dir === "asc" ? "arrow_upward" : "arrow_downward") : "unfold_more"} className="text-[14px]" />
                    </button>
                  ) : c.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody aria-busy={loading || undefined}>
          {loading ? Array.from({ length: skeletonRows }, (_, i) => <SkeletonRow key={i} cols={columns.length} />)
            : rows.length === 0 ? <tr><td colSpan={columns.length} className="px-4 py-10">{empty}</td></tr>
            : rows.map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? (e) => key(e, r) : undefined}
                  tabIndex={onRowClick ? 0 : undefined} aria-selected={selectedKey !== undefined ? selectedKey === k : undefined}
                  className={cls("border-b border-line last:border-0", onRowClick && "cursor-pointer hover:bg-surface-2 focus-visible:bg-surface-2",
                    selectedKey === k && "bg-accent-soft hover:bg-accent-soft")}>
                  {columns.map((c) => (
                    <td key={c.id} className={cls("h-11 px-4 align-middle", c.align === "right" && "whitespace-nowrap text-right num", hideClass(c.hideBelow))}>{c.cell(r)}</td>
                  ))}
                </tr>
              );
            })}
        </tbody>
      </table>
    </div>
  );
}
