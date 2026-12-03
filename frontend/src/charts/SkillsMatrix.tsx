import { cls, fmt } from "../lib/format";
import { SeriesMark } from "../ui";

const tint = (v: number) => (v >= 80 ? "bg-accent text-accent-ink" : v >= 60 ? "bg-accent/45 text-ink" : v >= 40 ? "bg-accent/25 text-ink" : "bg-accent/10 text-ink");

/** Skills of the compared candidates as a heatmap: stronger colour for higher proficiency; the market average last. */
export function SkillsMatrix({ rows, names }: { rows: { name: string; market: number | null; values: (number | null)[] }[]; names: string[] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label="Skills side by side" className="w-full border-separate border-spacing-[2px] text-base">
        <thead><tr>
          <th scope="col" className="h-9 pr-3 text-left text-xs font-medium text-ink-3">Skill</th>
          {names.map((n, i) => <th key={n + i} scope="col" className="h-9 px-2 text-center text-sm font-medium">
            <span className="inline-flex max-w-[160px] items-center gap-1.5"><SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={10} /><span className="truncate" title={n}>{n}</span></span></th>)}
          <th scope="col" className="h-9 px-2 text-center text-sm font-medium text-ink-2">Market</th>
        </tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name}>
            <th scope="row" className="pr-3 text-left font-normal"><span className="block max-w-[220px] truncate" title={r.name}>{r.name}</span></th>
            {r.values.map((v, i) => <td key={i} title={v == null ? "Not listed" : `${names[i]}: ${fmt(v, 0)}`}
              className={cls("num h-9 min-w-[72px] rounded text-center", v == null ? "text-ink-3" : cls(tint(v), "font-medium"))}>{v == null ? "—" : fmt(v, 0)}</td>)}
            <td className="num h-9 min-w-[72px] rounded border border-line text-center text-ink-2">{r.market == null ? "—" : fmt(r.market, 0)}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-3">Proficiency 0–100:
        {[["under 40", "bg-accent/10"], ["40–59", "bg-accent/25"], ["60–79", "bg-accent/45"], ["80+", "bg-accent"]].map(([l, c]) =>
          <span key={l} className="inline-flex items-center gap-1"><span className={cls("inline-block h-3 w-5 rounded-sm", c)} />{l}</span>)}
        <span>· — not listed</span></p>
    </div>
  );
}
