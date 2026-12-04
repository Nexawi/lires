import type { CompareResponse } from "../api/types";
import { poolStats } from "../lib/stats";

export type SeriesIndex = 1 | 2 | 3 | 4;
const series = (i: number) => (i + 1) as SeriesIndex;

export function toStrip(rows: { id: number; score: number | null }[], highlight: number[]) {
  const scored = rows.filter((r): r is { id: number; score: number } => typeof r.score === "number");
  const points = scored.map((r) => {
    const i = highlight.indexOf(r.id);
    return i >= 0 && i < 4 ? { id: r.id, score: r.score, highlighted: true, seriesIndex: series(i) } : { id: r.id, score: r.score, highlighted: false };
  });
  return { points, stats: poolStats(scored.map((r) => r.score)) };
}

export function criteriaMatrix(compare: CompareResponse) {
  const order: { name: string; weight: number }[] = [];
  for (const a of compare.items) for (const c of a.evaluation?.criteria ?? []) {
    if (!order.some((o) => o.name === c.name)) order.push({ name: c.name, weight: c.weight ?? 0 });
  }
  order.sort((x, y) => y.weight - x.weight);
  return order.map(({ name, weight }) => {
    const s = compare.insights.same_job ? poolStats(compare.pool?.criteria[name] ?? []) : null;
    return {
      criterion: name, weight, band: s ? ([s.p25, s.p75] as [number, number]) : null, median: s?.median ?? null,
      values: compare.items.slice(0, 4).map((a, i) => ({ id: a.application_id, value: a.evaluation?.criteria.find((c) => c.name === name)?.score ?? null, seriesIndex: series(i) })),
    };
  });
}

export function carScatter(rows: { id: number; score: number | null; expected_salary: number | null; car: number | null }[]) {
  const points: { id: number; x: number; y: number; car: number }[] = [];
  let skipped = 0;
  for (const r of rows) {
    if (typeof r.score !== "number" || !r.score || typeof r.expected_salary !== "number") { skipped++; continue; }
    points.push({ id: r.id, x: r.score, y: r.expected_salary, car: r.car ?? Math.round((r.expected_salary / r.score) * 100) / 100 });
  }
  return { points, skipped };
}

export function toSankey(flow: { source: string; target: string; value: number }[]) {
  const nodes: { name: string; value: number }[] = [];
  const at = (name: string) => {
    let i = nodes.findIndex((n) => n.name === name);
    if (i < 0) { nodes.push({ name, value: 0 }); i = nodes.length - 1; }
    return i;
  };
  const links = flow.filter((f) => f.value > 0).map((f) => ({ source: at(f.source), target: at(f.target), value: f.value }));
  const into = new Map<number, number>(), out = new Map<number, number>();
  for (const l of links) { into.set(l.target, (into.get(l.target) ?? 0) + l.value); out.set(l.source, (out.get(l.source) ?? 0) + l.value); }
  nodes.forEach((n, i) => { n.value = into.get(i) ?? out.get(i) ?? 0; });
  return { nodes, links };
}
