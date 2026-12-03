import { fmt } from "../../lib/format";
import { Key, Legend } from "./common";

type Axis = { name: string; a: number; b: number | null };
const S = 300, C = S / 2, RAD = 100;

/** Criteria as a radar: this candidate's shape against the company average's. Needs three criteria with a company figure;
 * with fewer it is a plain list. */
export function Radar({ label, axes, aLabel, bLabel }: { label: string; axes: Axis[]; aLabel: string; bLabel: string }) {
  const usable = axes.filter((x) => x.b != null);
  if (usable.length < 3) {
    return <ul aria-label={label} className="flex flex-col gap-1 text-base">{axes.map((x) =>
      <li key={x.name} className="flex justify-between gap-4"><span>{x.name}</span>
        <span className="num text-ink-2">{fmt(x.a)} <span className="text-ink-3">against</span> {x.b != null ? fmt(x.b) : "too few to compare"}</span></li>)}</ul>;
  }
  const n = usable.length;
  const pt = (i: number, v: number) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [C + Math.cos(ang) * RAD * (v / 100), C + Math.sin(ang) * RAD * (v / 100)] as const;
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  const summary = `${label}: ` + usable.map((x) => `${x.name} ${fmt(x.a)} against ${fmt(x.b)}`).join("; ") + ".";
  return (
    <figure>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${S} ${S}`} className="mx-auto block h-auto w-full max-w-[360px] overflow-visible">
        {[25, 50, 75, 100].map((g) => <polygon key={g} points={poly(usable.map(() => g))} className="fill-none stroke-line" strokeWidth={1} />)}
        {usable.map((_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={C} y1={C} x2={x} y2={y} className="stroke-line" strokeWidth={1} />; })}
        <polygon points={poly(usable.map((x) => x.b!))} className="fill-none stroke-series-2" strokeWidth={2} strokeDasharray="5 3" />
        <polygon points={poly(usable.map((x) => x.a))} className="fill-accent/15 stroke-accent" strokeWidth={2} />
        {usable.map((x, i) => { const [px, py] = pt(i, x.a); return <circle key={x.name} cx={px} cy={py} r={4} className="fill-accent stroke-surface" strokeWidth={2}>
          <title>{`${x.name}: ${fmt(x.a)} (company average ${fmt(x.b)})`}</title></circle>; })}
        {usable.map((x, i) => {
          const [lx, ly] = pt(i, 118);
          const anchor = Math.abs(lx - C) < 8 ? "middle" : lx > C ? "start" : "end";
          return <text key={x.name} x={lx} y={ly + 4} textAnchor={anchor} className="fill-ink-2 text-[11px]">{x.name.length > 18 ? `${x.name.slice(0, 17)}…` : x.name}</text>;
        })}
      </svg>
      <Legend>
        <Key mark={<rect x="1" y="3" width="12" height="8" className="fill-accent/15 stroke-accent" strokeWidth="2" />}>{aLabel}</Key>
        <Key mark={<line x1="0" x2="14" y1="7" y2="7" className="stroke-series-2" strokeWidth="2" strokeDasharray="4 2" />}>{bLabel}</Key>
      </Legend>
    </figure>
  );
}
