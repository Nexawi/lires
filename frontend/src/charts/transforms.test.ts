import { describe, expect, it } from "vitest";
import type { CompareResponse } from "../api/types";
import { carScatter, criteriaMatrix, toStrip } from "./transforms";

describe("chart transforms", () => {
  it("toStrip keeps scored applicants and marks the selected ones", () => {
    const rows = [50, 60, 70, 80, 90, null].map((score, i) => ({ id: i + 1, score }));
    const s = toStrip(rows, [4]);
    expect(s.points).toHaveLength(5);
    expect(s.points.find((p) => p.id === 4)).toMatchObject({ highlighted: true, seriesIndex: 1 });
    expect(s.points.filter((p) => p.highlighted)).toHaveLength(1);
    expect(s.stats).toEqual({ n: 5, p25: 60, median: 70, p75: 80 });
  });

  it("criteriaMatrix sorts by weight and gives each candidate a series", () => {
    const item = (id: number, sql: number, py: number) => ({ application_id: id, candidate: { name: `C${id}` },
      evaluation: { criteria: [{ name: "Python", weight: 30, score: py }, { name: "SQL", weight: 70, score: sql }] } });
    const cmp = { items: [item(1, 80, 60), item(2, 70, 75), item(3, 90, 40)], insights: { same_job: true },
      pool: { job_id: 1, score: [], car: [], points: [], criteria: { SQL: [60, 70, 80, 90, 85], Python: [40, 60, 75] } } } as unknown as CompareResponse;
    const m = criteriaMatrix(cmp);
    expect(m.map((r) => r.criterion)).toEqual(["SQL", "Python"]);
    expect(m[0].values.map((v) => v.seriesIndex)).toEqual([1, 2, 3]);
    expect(m[0].values.map((v) => v.value)).toEqual([80, 70, 90]);
    expect(m[0].band).toEqual([70, 85]);
    expect(m[1].band).toBeNull();
  });

  it("carScatter skips rows without a salary or score", () => {
    const r = carScatter([{ id: 1, score: 80, expected_salary: 1200, car: 15 }, { id: 2, score: 60, expected_salary: null, car: null },
      { id: 3, score: 70, expected_salary: 900, car: null }, { id: 4, score: 90, expected_salary: 1500, car: 16.7 }]);
    expect(r.points).toHaveLength(3);
    expect(r.skipped).toBe(1);
    expect(r.points.find((p) => p.id === 3)).toEqual({ id: 3, x: 70, y: 900, car: 12.86 });
  });
});

import { toSankey } from "./transforms";
describe("toSankey", () => {
  it("names each stage once and points links at them by index", () => {
    const s = toSankey([
      { source: "Applied", target: "Scored", value: 8 }, { source: "Applied", target: "Couldn't be read", value: 1 },
      { source: "Scored", target: "At or above the pass mark", value: 3 }, { source: "Scored", target: "Below the pass mark", value: 5 },
      { source: "At or above the pass mark", target: "Interview", value: 2 }, { source: "At or above the pass mark", target: "Waiting for review", value: 1 },
      { source: "Below the pass mark", target: "Waiting for review", value: 5 },
    ]);
    expect(s.nodes.map((n) => n.name)).toEqual(["Applied", "Scored", "Couldn't be read", "At or above the pass mark", "Below the pass mark", "Interview", "Waiting for review"]);
    expect(s.links[0]).toEqual({ source: 0, target: 1, value: 8 });
    expect(s.links[s.links.length - 1]).toEqual({ source: 4, target: 6, value: 5 });
    expect(s.nodes.find((n) => n.name === "Waiting for review")?.value).toBe(6);
    expect(s.nodes[0].value).toBe(9);
  });
  it("is empty without flows", () => {
    expect(toSankey([])).toEqual({ nodes: [], links: [] });
  });
});
