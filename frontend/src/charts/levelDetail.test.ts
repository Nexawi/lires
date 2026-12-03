import { describe, expect, it } from "vitest";
import type { CompareResponse } from "../api/types";
import { B } from "../test/fixtures";
import { companyFacts, criteriaLevels, headToHead, jobFacts, marketFacts, skillLevels, skillsMatrix, tooFew } from "./levelDetail";

describe("comparison detail", () => {
  it("job facts carry rank, spread, gaps and cost per point", () => {
    const r = jobFacts(B, 80);
    expect(r.map((x) => x.label)).toEqual(["Rank", "Percentile", "Average", "Median", "Top score", "Middle half", "Pass mark", "Cost per point"]);
    expect(r[0].value).toBe("3rd of 12");
    expect(r.find((x) => x.label === "Top score")!.diff).toBe(-11);
    expect(r.find((x) => x.label === "Pass mark")!.diff).toBe(5);
    expect(r.find((x) => x.label === "Average")!.diff).toBe(7.6);
    expect(r.find((x) => x.label === "Middle half")!.reference).toBe("70–82");
    expect(r.find((x) => x.label === "Middle half")!.note).toBe("Within the middle half");
    const cost = r.find((x) => x.label === "Cost per point")!;
    expect(cost.lowerIsBetter).toBe(true); expect(cost.diff).toBe(3.3);
  });

  it("small company groups say so instead of showing a number", () => {
    const r = companyFacts(B, 80);
    expect(r.map((x) => x.label)).toEqual(["Percentile", "Average", "Median", "Middle half", "People moved forward", "People hired"]);
    const hired = r.find((x) => x.label === "People hired")!;
    expect(hired.reference).toBe(tooFew(2)); expect(hired.reference).toBe("Too few to compare (2)"); expect(hired.diff).toBeNull();
    expect(r.find((x) => x.label === "People moved forward")!.diff).toBe(-1.2);
  });

  it("places the salary on the market band, and copes with no salary", () => {
    const r = marketFacts(B, 80);
    expect(r.map((x) => x.label)).toEqual(["Market median score", "Salary", "Cost per point"]);
    const sal = r.find((x) => x.label === "Salary")!;
    expect(sal.note).toBe("Above the market range"); expect(sal.diff).toBe(40); expect(sal.unit).toBe("%");
    const none = marketFacts({ ...B, market: { ...B.market, salary_used: null, car: null, salary_delta_pct: null } }, 80);
    expect(none.find((x) => x.label === "Salary")!.value).toBe("No salary given");
    expect(none.find((x) => x.label === "Salary")!.diff).toBeNull();
    expect(none.find((x) => x.label === "Cost per point")!.value).toBe("—");
  });

  it("joins criteria and skills across the levels", () => {
    const c = criteriaLevels(B);
    expect(c.map((x) => x.name)).toEqual(["SQL", "Python"]);
    expect(c[0]).toMatchObject({ score: 90, job: 78.5, jobBand: [74, 85], company: null, companyCount: 3 });
    const s = skillLevels(B);
    expect(s[0]).toMatchObject({ skill: "SQL", candidate: 88, company: 71, holders: 15, market: 74, prevalence: 0.72 });
    expect(s[1].company).toBeNull();
  });

  const item = (id: number, o: { score: number; rank: number; pct: number; years: number | null; edu: string; salary: number | null; car: number | null;
    verdict: string; high: number; crit: Record<string, number>; skills: Record<string, number> }) => ({
    application_id: id, suitability_score: o.score, salary_used: o.salary, cost_to_ability_ratio: o.car,
    candidate: { name: `P${id}`, years_experience: o.years, education: o.edu, skills: Object.entries(o.skills).map(([skill_name, proficiency_level]) => ({ skill_name, proficiency_level })) },
    evaluation: { criteria: Object.entries(o.crit).map(([name, score]) => ({ name, score, weight: 10 })), recommendation: { verdict: o.verdict },
      gaps: Array.from({ length: o.high }, (_, i) => ({ skill: `g${i}`, impact: "high" })) },
    benchmark: { ...B, local: { ...B.local, rank: o.rank, batch_size: 12 }, organizational: { ...B.organizational, percentile: o.pct } },
  });
  const ITEMS = [
    item(1, { score: 88, rank: 1, pct: 95, years: 6, edu: "BSc", salary: 1200, car: 13.6, verdict: "Strong", high: 0, crit: { SQL: 90, Python: 80 }, skills: { SQL: 90, Python: 70, Docker: 50 } }),
    item(2, { score: 80, rank: 3, pct: 82, years: 6, edu: "MSc", salary: 1000, car: 12.5, verdict: "Good", high: 1, crit: { SQL: 85, Python: 80 }, skills: { SQL: 80, Python: 75 } }),
    item(3, { score: 70, rank: 6, pct: 60, years: null, edu: "BSc", salary: null, car: null, verdict: "Fair", high: 2, crit: { SQL: 70, Python: 60, Go: 99 }, skills: { SQL: 60, Go: 95 } }),
  ] as unknown as CompareResponse["items"];

  it("head to head marks the best column, ignores ties and counts only shared criteria", () => {
    const rows = headToHead(ITEMS);
    expect(rows.map((r) => r.label)).toEqual(["Score", "Rank in their job", "Company percentile", "Criteria led", "Years of experience",
      "Education", "Expected salary", "Cost per point", "Verdict", "Serious gaps"]);
    const row = (l: string) => rows.find((r) => r.label === l)!;
    expect(row("Score").best).toBe(0);
    expect(row("Rank in their job").values[1]).toBe("3rd of 12");
    expect(row("Rank in their job").best).toBe(0);
    expect(row("Years of experience").best).toBeNull();          // 6 and 6 tie
    expect(row("Expected salary").best).toBe(1);
    expect(row("Expected salary").values[2]).toBe("—");
    expect(row("Education").best).toBeNull();
    expect(row("Criteria led").values).toEqual(["1", "0", "0"]);  // SQL led by P1; Python tied; Go not shared
    expect(row("Serious gaps").best).toBe(0);
  });

  it("skills matrix puts shared skills first and caps at the limit", () => {
    const m = skillsMatrix(ITEMS, 3);
    expect(m.map((r) => r.name)).toEqual(["SQL", "Python", "Go"]);
    expect(m[0].values).toEqual([90, 80, 60]);
    expect(m[0].market).toBe(74);
    expect(m[1].values[2]).toBeNull();
    expect(skillsMatrix(ITEMS)).toHaveLength(4);
  });
});

describe("review fixes (Dec 2026)", () => {
  const EST = { ...B, market: { ...B.market, salary_used: 1000, salary_source: "market", salary_delta_pct: 0 } } as typeof B;

  it("a market-estimated salary is not shown as the candidate's own", () => {
    const m = marketFacts(EST, 80);
    const sal = m.find((x) => x.label === "Salary")!;
    expect(sal.value).toBe("No salary given"); expect(sal.diff).toBeNull(); expect(sal.note).toBe("Market estimate used: 1,000 BHD");
    const cost = m.find((x) => x.label === "Cost per point")!;
    expect(cost.value).toBe("17.5 (estimate)"); expect(cost.diff).toBeNull();
    const jcost = jobFacts(EST, 80).find((x) => x.label === "Cost per point")!;
    expect(jcost.value).toBe("17.5 (estimate)"); expect(jcost.diff).toBeNull();
  });

  it("a figure missing from an older comparison reads as a dash, not as too few", () => {
    const old = { ...B, organizational: { ...B.organizational, advanced: undefined, hired: undefined, org_median: undefined, p25: undefined, p75: undefined } } as typeof B;
    const r = companyFacts(old, 80);
    for (const l of ["People moved forward", "People hired", "Median", "Middle half"]) expect(r.find((x) => x.label === l)!.reference).toBe("—");
  });

  it("head to head marks estimated salaries and leaves them out of the best", () => {
    const items = [
      { application_id: 1, suitability_score: 88, salary_used: 1000, salary_source: "market", cost_to_ability_ratio: 11.4, candidate: { name: "A" }, evaluation: null, benchmark: B },
      { application_id: 2, suitability_score: 80, salary_used: 1200, salary_source: "resume", cost_to_ability_ratio: 15, candidate: { name: "B" }, evaluation: null, benchmark: B },
      { application_id: 3, suitability_score: 70, salary_used: 1300, salary_source: "resume", cost_to_ability_ratio: 18.6, candidate: { name: "C" }, evaluation: null, benchmark: B },
    ] as unknown as CompareResponse["items"];
    const rows = headToHead(items);
    const sal = rows.find((r) => r.label === "Expected salary")!;
    expect(sal.values[0]).toBe("1,000 BHD (market estimate)"); expect(sal.best).toBe(1);
    const cost = rows.find((r) => r.label === "Cost per point")!;
    expect(cost.values[0]).toBe("11.4 (estimate)"); expect(cost.best).toBe(1);
  });
});
