/** A candidate against every level in detail: this job's applicants, the company, the market, and other candidates.
 * Pure functions from the API's Benchmark block to rows the comparison components draw. */
import type { Benchmark, CompareResponse } from "../api/types";
import { fmt } from "../lib/format";
import { ordinal } from "../lib/stats";

export type FactRow = { label: string; value: string; reference: string; diff: number | null; lowerIsBetter?: boolean; note?: string; unit?: string };
export const tooFew = (n: number) => `Too few to compare (${n})`;
/** True when the salary behind cost per point is the market's estimate, because the CV gave none. */
export const estimated = (b: Benchmark) => b.market?.salary_source === "market";

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const minus = (a: number | null | undefined, b: number | null | undefined, round = r1) => (num(a) && num(b) ? round(a - b) : null);

function place(v: number, lo: number, hi: number, what: string) {
  return v < lo ? `Below the ${what}` : v > hi ? `Above the ${what}` : `Within the ${what}`;
}

export function jobFacts(b: Benchmark, score: number): FactRow[] {
  const l = b.local ?? ({} as Benchmark["local"]);
  const band = num(l.p25) && num(l.p75);
  const s = fmt(score);
  const est = estimated(b);
  return [
    { label: "Rank", value: l.rank ? `${ordinal(l.rank)} of ${l.batch_size}` : "—", reference: "", diff: null },
    { label: "Percentile", value: num(l.percentile) ? ordinal(Math.round(l.percentile)) : "—", reference: "", diff: null },
    { label: "Average", value: s, reference: fmt(l.batch_avg), diff: minus(score, l.batch_avg) },
    { label: "Median", value: s, reference: fmt(l.batch_median), diff: minus(score, l.batch_median) },
    { label: "Top score", value: s, reference: fmt(l.batch_top), diff: minus(score, l.batch_top) },
    { label: "Middle half", value: s, reference: band ? `${fmt(l.p25)}–${fmt(l.p75)}` : l.p25 === undefined ? "—" : tooFew(l.batch_size), diff: null,
      note: band ? place(score, l.p25!, l.p75!, "middle half") : undefined },
    { label: "Pass mark", value: s, reference: fmt(l.threshold), diff: num(l.gap_to_threshold) ? l.gap_to_threshold : minus(score, l.threshold) },
    { label: "Cost per point", value: num(l.car) ? `${fmt(l.car, 2)}${est ? " (estimate)" : ""}` : "—", reference: num(l.batch_avg_car) ? `${fmt(l.batch_avg_car, 2)} average` : "—",
      diff: est ? null : minus(l.car, l.batch_avg_car, r1), lowerIsBetter: true },
  ];
}

export function companyFacts(b: Benchmark, score: number): FactRow[] {
  const o = b.organizational ?? ({} as Benchmark["organizational"]);
  const s = fmt(score);
  // undefined: not in this (older) comparison → "—"; null: computed but too few people → say so
  const group = (label: string, g?: { count: number; avg: number | null }): FactRow =>
    ({ label, value: s, reference: !g ? "—" : num(g.avg) ? `${fmt(g.avg)} average of ${g.count}` : tooFew(g.count), diff: g ? minus(score, g.avg) : null });
  const band = num(o.p25) && num(o.p75);
  return [
    { label: "Percentile", value: num(o.percentile) ? ordinal(Math.round(o.percentile)) : "—", reference: `of ${o.population}`, diff: null },
    { label: "Average", value: s, reference: fmt(o.org_avg), diff: minus(score, o.org_avg) },
    { label: "Median", value: s, reference: num(o.org_median) ? fmt(o.org_median) : o.org_median === undefined ? "—" : tooFew(o.population), diff: minus(score, o.org_median) },
    { label: "Middle half", value: s, reference: band ? `${fmt(o.p25)}–${fmt(o.p75)}` : o.p25 === undefined ? "—" : tooFew(o.population), diff: null,
      note: band ? place(score, o.p25!, o.p75!, "middle half") : undefined },
    group("People moved forward", o.advanced),
    group("People hired", o.hired),
  ];
}

export function marketFacts(b: Benchmark, score: number): FactRow[] {
  const m = b.market ?? ({} as Benchmark["market"]);
  const est = estimated(b);
  // a salary the pipeline took from the market (none on the CV) is not the candidate's own
  const salary = num(m.salary_used) && !est ? m.salary_used : null;
  return [
    { label: "Market median score", value: fmt(score), reference: fmt(m.median_suitability), diff: num(m.score_delta) ? m.score_delta : minus(score, m.median_suitability) },
    { label: "Salary", value: salary !== null ? `${fmt(salary, 0)} BHD` : "No salary given",
      reference: `${fmt(m.salary_p25, 0)} / ${fmt(m.salary_p50, 0)} / ${fmt(m.salary_p75, 0)} BHD`,
      diff: salary !== null && num(m.salary_delta_pct) ? m.salary_delta_pct : null, unit: "%", lowerIsBetter: true,
      note: est && num(m.salary_used) ? `Market estimate used: ${fmt(m.salary_used, 0)} BHD`
        : salary !== null && num(m.salary_p25) && num(m.salary_p75) ? place(salary, m.salary_p25, m.salary_p75, "market range") : undefined },
    { label: "Cost per point", value: num(m.car) ? `${fmt(m.car, 2)}${est ? " (estimate)" : ""}` : "—", reference: num(m.market_car) ? fmt(m.market_car, 2) : "—",
      diff: est ? null : minus(m.car, m.market_car), lowerIsBetter: true },
  ];
}

export type CriterionLevels = { name: string; weight: number; score: number; job: number | null; jobBand: [number, number] | null; company: number | null; companyCount: number };

export function criteriaLevels(b: Benchmark): CriterionLevels[] {
  const company = new Map((b.organizational?.criteria ?? []).map((c) => [c.name, c]));
  return [...(b.local?.criteria ?? [])].sort((x, y) => (y.weight ?? 0) - (x.weight ?? 0)).map((c) => {
    const co = company.get(c.name);
    return { name: c.name, weight: c.weight ?? 0, score: c.score, job: c.batch_avg ?? null,
      jobBand: num(c.p25) && num(c.p75) ? [c.p25, c.p75] : null, company: co?.company_avg ?? null, companyCount: co?.count ?? 0 };
  });
}

export type SkillLevels = { skill: string; candidate: number; company: number | null; holders: number; population: number; market: number | null; prevalence: number | null };

export function skillLevels(b: Benchmark): SkillLevels[] {
  const company = new Map((b.organizational?.skills ?? []).map((s) => [s.skill, s]));
  return (b.market?.skills ?? []).map((s) => {
    const co = company.get(s.skill);
    return { skill: s.skill, candidate: s.candidate, company: co?.company_avg ?? null, holders: co?.holders ?? 0,
      population: co?.population ?? 0, market: s.market, prevalence: s.prevalence };
  });
}

export type H2HRow = { label: string; values: string[]; best: number | null };
type Item = CompareResponse["items"][number];

/** Index of the single best value, or null when it's tied or nothing can be compared. */
function bestOf(values: (number | null | undefined)[], lower = false): number | null {
  const ok = values.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => num(p[0]));
  if (ok.length < 2) return null;
  const top = lower ? Math.min(...ok.map((p) => p[0])) : Math.max(...ok.map((p) => p[0]));
  const at = ok.filter((p) => p[0] === top);
  return at.length === 1 ? at[0][1] : null;
}

function criteriaLed(items: Item[]): number[] {
  const led = items.map(() => 0);
  const sets = items.map((a) => new Map((a.evaluation?.criteria ?? []).map((c) => [c.name, c.score])));
  const shared = [...sets[0]?.keys() ?? []].filter((n) => sets.every((s) => s.has(n)));
  for (const n of shared) {
    const i = bestOf(sets.map((s) => s.get(n)));
    if (i !== null) led[i]++;
  }
  return led;
}

const isEst = (a: Item) => a.salary_source === "market";
/** Fill in the estimated values left out of the comparison, labelled as estimates (never marked best). */
function marked(r: H2HRow, items: Item[], get: (a: Item) => number | null | undefined, show: (v: number) => string): H2HRow {
  return { ...r, values: r.values.map((v, i) => { const x = get(items[i]); return isEst(items[i]) && num(x) ? show(x) : v; }) };
}

export function headToHead(items: Item[]): H2HRow[] {
  const row = (label: string, nums: (number | null | undefined)[], show: (v: number, a: Item) => string, lower = false): H2HRow =>
    ({ label, values: nums.map((v, i) => (num(v) ? show(v, items[i]) : "—")), best: bestOf(nums, lower) });
  const text = (label: string, vals: (string | null | undefined)[]): H2HRow => ({ label, values: vals.map((v) => v || "—"), best: null });
  const led = criteriaLed(items);
  return [
    row("Score", items.map((a) => a.suitability_score), (v) => fmt(v)),
    row("Rank in their job", items.map((a) => a.benchmark?.local?.rank), (v, a) => `${ordinal(v)} of ${a.benchmark.local.batch_size}`, true),
    row("Company percentile", items.map((a) => a.benchmark?.organizational?.percentile), (v) => ordinal(Math.round(v))),
    row("Criteria led", led, (v) => String(v)),
    row("Years of experience", items.map((a) => a.candidate?.years_experience), (v) => fmt(v, v % 1 ? 1 : 0)),
    text("Education", items.map((a) => a.candidate?.education)),
    marked(row("Expected salary", items.map((a) => (isEst(a) ? null : a.salary_used)), (v) => `${fmt(v, 0)} BHD`, true),
      items, (a) => a.salary_used, (v) => `${fmt(v, 0)} BHD (market estimate)`),
    marked(row("Cost per point", items.map((a) => (isEst(a) ? null : a.cost_to_ability_ratio)), (v) => fmt(v, 2), true),
      items, (a) => a.cost_to_ability_ratio, (v) => `${fmt(v, 2)} (estimate)`),
    text("Verdict", items.map((a) => a.evaluation?.recommendation?.verdict)),
    row("Serious gaps", items.map((a) => (a.evaluation ? (a.evaluation.gaps ?? []).filter((g) => g.impact === "high").length : null)), (v) => String(v), true),
  ];
}

export function skillsMatrix(items: Item[], limit = 12): { name: string; market: number | null; values: (number | null)[] }[] {
  const per = items.map((a) => new Map((a.candidate?.skills ?? []).map((s) => [s.skill_name, s.proficiency_level])));
  const market = new Map<string, number | null>();
  for (const a of items) for (const s of a.benchmark?.market?.skills ?? []) if (!market.has(s.skill) || market.get(s.skill) == null) market.set(s.skill, s.market);
  const names = [...new Set(per.flatMap((m) => [...m.keys()]))];
  const held = (n: string) => per.filter((m) => m.has(n)).length;
  const peak = (n: string) => Math.max(...per.map((m) => m.get(n) ?? 0));
  names.sort((a, b) => held(b) - held(a) || peak(b) - peak(a) || a.localeCompare(b));
  return names.slice(0, limit).map((name) => ({ name, market: market.get(name) ?? null, values: per.map((m) => m.get(name) ?? null) }));
}

/** The job's scores in ten bins of ten points (100 falls in the last); the candidate's own bin is marked. */
export function histogram(values: number[], score: number, bins = 10): { from: number; to: number; count: number; mine: boolean }[] {
  const w = 100 / bins;
  const at = (v: number) => Math.min(bins - 1, Math.max(0, Math.floor(v / w)));
  const out = Array.from({ length: bins }, (_, i) => ({ from: r1(i * w), to: r1((i + 1) * w), count: 0, mine: false }));
  for (const v of values) if (num(v)) out[at(v)].count++;
  if (num(score)) out[at(score)].mine = true;
  return out;
}
