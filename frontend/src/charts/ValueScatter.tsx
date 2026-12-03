import { CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { fmt } from "../lib/format";
import { SeriesMark } from "../ui";
import type { SeriesIndex } from "./transforms";

type Pt = { id: number; x: number; y: number; car: number };
const AXIS = { fill: "rgb(var(--ink-3))", fontSize: 12 };

/** Score against salary. Diagonals are equal cost-to-ability (BHD per point) at the pool's quartiles; points below a
 * line are better value than it. The shaded band is the market salary range for the role. */
export function ValueScatter({ points, selected, names, carLines, market }: {
  points: Pt[]; selected: number[]; names: Record<number, string>;
  carLines: { car: number; label: string }[]; market: { p25: number; p75: number } | null;
}) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y).concat(market ? [market.p75] : []);
  const x0 = Math.max(0, Math.floor((Math.min(...xs, 100) - 5) / 10) * 10);
  const yMax = Math.ceil((Math.max(...ys, 500) * 1.1) / 100) * 100;
  const pool = points.filter((p) => !selected.includes(p.id));
  const marked = points.filter((p) => selected.includes(p.id));
  const seg = (car: number) => {
    const x2 = Math.min(100, yMax / car);
    return [{ x: x0, y: car * x0 }, { x: x2, y: car * x2 }];
  };
  return (
    <div className="h-[340px]" role="img" aria-label={`Score against salary for ${points.length} applicants. ` +
      marked.map((m) => `${names[m.id] ?? "Candidate"}: score ${m.x}, ${fmt(m.y, 0)} BHD, ${fmt(m.car, 2)} BHD per point`).join(". ")}>
      <ResponsiveContainer>
        <ScatterChart margin={{ top: 12, right: 16, bottom: 24, left: 8 }}>
          <CartesianGrid stroke="rgb(var(--line))" />
          <XAxis type="number" dataKey="x" domain={[x0, 100]} tick={AXIS} stroke="rgb(var(--line-strong))" tickLine={false}
            label={{ value: "Score", position: "insideBottom", offset: -14, fill: "rgb(var(--ink-3))", fontSize: 12 }} />
          <YAxis type="number" dataKey="y" domain={[0, yMax]} tick={AXIS} stroke="rgb(var(--line-strong))" tickLine={false} width={56}
            label={{ value: "BHD a month", angle: -90, position: "insideLeft", offset: 4, fill: "rgb(var(--ink-3))", fontSize: 12 }} />
          {market && <ReferenceArea y1={market.p25} y2={market.p75} fill="rgb(var(--band))" fillOpacity={0.55} stroke="none" ifOverflow="hidden"
            label={{ value: "Market salary range", position: "insideTopLeft", fill: "rgb(var(--ink-2))", fontSize: 12 }} />}
          {carLines.map((l) => (
            <ReferenceLine key={l.label} segment={seg(l.car)} stroke="rgb(var(--median))" strokeDasharray="4 4" ifOverflow="hidden" />
          ))}
          <Tooltip cursor={false} content={({ payload }) => {
            const p = payload?.[0]?.payload as Pt | undefined;
            if (!p) return null;
            return (
              <div className="rounded-control border border-line bg-surface px-3 py-2 text-sm shadow-overlay">
                {names[p.id] && <div className="font-medium">{names[p.id]}</div>}
                <div className="num text-ink-2">Score {fmt(p.x)} · {fmt(p.y, 0)} BHD · {fmt(p.car, 2)} BHD per point</div>
              </div>
            );
          }} />
          <Scatter data={pool} fill="rgb(var(--ink-3))" fillOpacity={0.5} shape="circle" isAnimationActive={false} />
          <Scatter data={marked} isAnimationActive={false} shape={(props: { cx?: number; cy?: number; payload?: Pt }) => {
            const i = (selected.indexOf(props.payload!.id) + 1) as SeriesIndex;
            return <g transform={`translate(${(props.cx ?? 0) - 8},${(props.cy ?? 0) - 8})`}><SeriesMark index={i} size={16} /></g>;
          }} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
