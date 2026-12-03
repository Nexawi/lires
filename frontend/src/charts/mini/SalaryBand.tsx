import { useId } from "react";
import { fmt } from "../../lib/format";
import { scale } from "./common";

const W = 480, H = 92, L = 12, R = 12;

/** The market's salary range for the role as a shaded band, its median as a line, and this candidate's salary as a pin. */
export function SalaryBand({ label, p25, p50, p75, salary }: { label: string; p25: number; p50: number; p75: number; salary: number | null }) {
  const id = useId().replace(/:/g, "");
  const lo = Math.min(p25 * 0.7, salary != null ? salary * 0.92 : Infinity);
  const hi = Math.max(p75 * 1.3, salary != null ? salary * 1.08 : -Infinity);
  const x = scale(lo, hi, L, W - R);
  const where = salary == null ? "" : salary < p25 ? "below" : salary > p75 ? "above" : "within";
  const summary = `${label}: the market range runs ${fmt(p25, 0)}–${fmt(p75, 0)} BHD a month, median ${fmt(p50, 0)}. ` +
    (salary != null ? `This candidate's ${fmt(salary, 0)} BHD is ${where} that range.` : "No salary given for this candidate.");
  return (
    <svg role="img" aria-label={summary} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[640px] overflow-visible">
      <defs><linearGradient id={`sb${id}`} x1="0" x2="1">
        <stop offset="0" className="[stop-color:rgb(var(--band))]" stopOpacity="0.35" />
        <stop offset="0.5" className="[stop-color:rgb(var(--band))]" stopOpacity="1" />
        <stop offset="1" className="[stop-color:rgb(var(--band))]" stopOpacity="0.35" /></linearGradient></defs>
      <rect x={L} y={38} width={W - L - R} height={14} rx={7} className="fill-track" />
      <rect x={x(p25)} y={34} width={x(p75) - x(p25)} height={22} rx={6} fill={`url(#sb${id})`}><title>{`Market range ${fmt(p25, 0)}–${fmt(p75, 0)} BHD`}</title></rect>
      <line x1={x(p50)} x2={x(p50)} y1={30} y2={60} className="stroke-ink" strokeWidth={2}><title>{`Market median ${fmt(p50, 0)} BHD`}</title></line>
      {[["p25", p25], ["median", p50], ["p75", p75]].map(([k, v]) => <text key={k as string} x={x(v as number)} y={76} textAnchor="middle" className="num fill-ink-3 text-[10px]">{fmt(v as number, 0)}</text>)}
      {salary != null && <g><title>{`This candidate: ${fmt(salary, 0)} BHD`}</title>
        <line x1={x(salary)} x2={x(salary)} y1={16} y2={52} className="stroke-accent" strokeWidth={2} />
        <circle cx={x(salary)} cy={16} r={5} className="fill-accent stroke-surface" strokeWidth={2} />
        <text x={x(salary)} y={6} textAnchor={x(salary) > W - 90 ? "end" : x(salary) < 90 ? "start" : "middle"} className="num fill-ink text-[11px] font-semibold">{fmt(salary, 0)} BHD</text></g>}
      <text x={L} y={H - 2} className="fill-ink-3 text-[10px]">BHD a month · shaded: market p25–p75 · line: median</text>
    </svg>
  );
}
