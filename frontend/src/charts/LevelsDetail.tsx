import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CompareResponse } from "../api/types";
import { SeriesMark } from "../ui";
import { companyFacts, FactRow, jobFacts, marketFacts } from "./levelDetail";
import { signed } from "./Levels";

type Item = CompareResponse["items"][number];
const AXIS = { fill: "rgb(var(--ink-3))", fontSize: 12 };
const LEVELS = [
  { key: "job", label: "This job's average", ref: (a: Item) => a.benchmark?.local?.batch_avg },
  { key: "company", label: "Company average", ref: (a: Item) => a.benchmark?.organizational?.org_avg },
  { key: "market", label: "Market median", ref: (a: Item) => a.benchmark?.market?.median_suitability },
] as const;
const d = (a: number | null | undefined, b: number | null | undefined) => (typeof a === "number" && typeof b === "number" ? Math.round((a - b) * 10) / 10 : null);

/** The hover card. Each entry is named from its own series key (p0…p3): recharts leaves out null values, so the
 * position in the list is not the person. */
export function DiffTooltip({ label, names, payload }: { label: string; names: string[]; payload: { dataKey: string; value: number | null }[] }) {
  if (!payload.length) return null;
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 text-sm shadow-sm">
      <p className="mb-1 font-medium">Against {label.toLowerCase()}</p>
      {payload.map((p) => { const i = Number(p.dataKey.slice(1)); return (
        <p key={p.dataKey} className="num flex items-center gap-2"><SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={9} />{names[i]}: {signed(p.value)}</p>); })}
    </div>
  );
}

/** One cell of a level table: the difference when there is one, otherwise what the figure says. */
function cell(r: FactRow) {
  if (r.diff != null) return `${signed(r.diff, r.unit === "%" ? 0 : 1)}${r.unit ?? ""}`;
  if (r.value === "No salary given" || r.value === "—") return r.value;
  if (r.note) return r.note;
  if (!r.reference || r.reference.startsWith("of ")) return r.value;
  return r.reference;
}

function LevelTable({ title, facts, names }: { title: string; facts: FactRow[][]; names: string[] }) {
  return (
    <table aria-label={title} className="w-full border-collapse text-base">
      <thead><tr className="border-b border-line">
        <th scope="col" className="h-9 pr-3 text-left text-sm font-semibold">{title}</th>
        {names.map((n, i) => <th key={n + i} scope="col" className="h-9 px-3 text-right text-sm font-medium">
          <span className="inline-flex max-w-[160px] items-center gap-1.5"><SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={10} /><span className="truncate" title={n}>{n}</span></span></th>)}
      </tr></thead>
      <tbody>{(facts[0] ?? []).map((r, k) => {
        const refs = new Set(facts.map((f) => f[k]?.reference));
        return (
          <tr key={r.label} className="border-b border-line last:border-0">
            <th scope="row" className="py-1.5 pr-3 text-left font-normal text-ink-2">{r.label}
              {refs.size === 1 && r.reference && !r.reference.startsWith("of ") && r.diff != null && <span className="num ml-1.5 text-sm text-ink-3">({r.reference})</span>}</th>
            {facts.map((f, i) => <td key={i} className="num py-1.5 px-3 text-right">{f[k] ? cell(f[k]) : "—"}</td>)}
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/** Each compared candidate's difference from the job, the company and the market as grouped bars (one colour per
 * person, as everywhere on this page), then the full figures for each level. */
export function LevelsDetail({ items, names }: { items: Item[]; names: string[] }) {
  const data = LEVELS.map((l) => ({ level: l.label, ...Object.fromEntries(items.map((a, i) => [`p${i}`, d(a.suitability_score, l.ref(a))])) }));
  const vals = data.flatMap((row) => items.map((_, i) => (row as Record<string, unknown>)[`p${i}`] as number | null)).filter((v): v is number => v != null);
  // zero always shows; the axis only reaches below it when someone is below a level
  const lo = Math.min(0, Math.floor(Math.min(...vals, 0) / 5) * 5);
  const hi = Math.max(10, Math.ceil(Math.max(...vals, 0) / 5) * 5 + 5);
  const step = Math.max(5, Math.ceil((hi - lo) / 5 / 5) * 5);
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const summary = "Difference from each level: " + items.map((a, i) => `${names[i]} ` + LEVELS.map((l) => `${l.label} ${signed(d(a.suitability_score, l.ref(a)))}`).join(", ")).join("; ") + ".";
  const facts = (f: typeof jobFacts) => items.map((a) => (a.benchmark ? f(a.benchmark, a.suitability_score ?? 0) : []));
  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="h-[260px]" role="img" aria-label={summary}>
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 18, right: 12, bottom: 4, left: 0 }} barGap={2} barCategoryGap="24%">
              <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
              <XAxis dataKey="level" tick={AXIS} stroke="rgb(var(--line-strong))" tickLine={false} />
              <YAxis domain={[lo, hi]} ticks={ticks} tick={AXIS} stroke="rgb(var(--line-strong))" tickLine={false} width={40} tickFormatter={(v) => signed(v, 0)} />
              <ReferenceLine y={0} stroke="rgb(var(--ink-3))" />
              <Tooltip cursor={{ fill: "rgb(var(--track))" }} content={({ payload, label }) => <DiffTooltip label={String(label)} names={names}
                payload={(payload ?? []).map((p) => ({ dataKey: String(p.dataKey), value: p.value as number }))} />} />
              {items.map((_, i) => <Bar key={i} dataKey={`p${i}`} name={names[i]} fill={`rgb(var(--series-${i + 1}))`} radius={[3, 3, 3, 3]} maxBarSize={28} isAnimationActive={false}>
                <LabelList dataKey={`p${i}`} position="top" formatter={(v: number) => signed(v)} style={{ fill: "rgb(var(--ink-2))", fontSize: 11 }} />
              </Bar>)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
          {names.map((n, i) => <span key={n + i} className="inline-flex items-center gap-1.5"><SeriesMark index={(i + 1) as 1 | 2 | 3 | 4} size={10} />{n}</span>)}
          <span className="text-ink-3">Above zero: higher than that level.</span></p>
      </div>
      <div className="flex flex-col gap-6">
        <LevelTable title="This job" facts={facts(jobFacts)} names={names} />
        <LevelTable title="Your company" facts={facts(companyFacts)} names={names} />
        <LevelTable title="The market" facts={facts(marketFacts)} names={names} />
      </div>
      <p className="text-sm text-ink-3">Differences are each candidate's figure minus the one in brackets; for salary and cost per point, lower is better.</p>
    </div>
  );
}
