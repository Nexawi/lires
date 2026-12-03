import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { histogram } from "../levelDetail";
import { BoxPlot } from "./BoxPlot";
import { BulletChart } from "./BulletChart";
import { DivergingBars } from "./DivergingBars";
import { Histogram } from "./Histogram";
import { QuadrantScatter } from "./QuadrantScatter";
import { Radar } from "./Radar";
import { SalaryBand } from "./SalaryBand";

describe("mini charts", () => {
  it("histogram bins scores in tens, counts 100 in the last bin and marks the candidate's bin", () => {
    const b = histogram([55, 62, 68, 71, 74, 79, 83, 91, 100], 74);
    expect(b).toHaveLength(10);
    expect(b[7]).toEqual({ from: 70, to: 80, count: 3, mine: true });
    expect(b[9].count).toBe(2);
    expect(b.filter((x) => x.mine)).toHaveLength(1);
    expect(histogram([], 100)[9].mine).toBe(true);
  });

  it("every chart is an image with a summary a screen reader can read", () => {
    render(<>
      <Histogram label="Scores among this job's applicants" bins={histogram([60, 70, 80, 90], 82)} threshold={75} />
      <BulletChart label="Criteria against the job" rows={[{ name: "SQL", weight: 70, score: 90, job: 78, jobBand: [74, 85], company: null, companyCount: 0 }]} />
      <BoxPlot label="Spread across the company" stats={{ p25: 61, median: 69, p75: 77 }} markers={[{ key: "me", label: "This candidate", value: 80 }, { key: "advanced", label: "Moved forward (avg)", value: null, missing: "Too few to compare (2)" }]} />
      <Radar label="Criteria against the company" axes={[{ name: "A", a: 80, b: 60 }, { name: "B", a: 70, b: 65 }, { name: "C", a: 90, b: 70 }]} aLabel="This candidate" bLabel="Company average" />
      <DivergingBars label="Skills against the company" rows={[{ label: "SQL", diff: 12 }, { label: "Go", diff: -8 }]} />
      <SalaryBand label="Salary against the market" p25={800} p50={1000} p75={1300} salary={1400} />
      <QuadrantScatter label="Skills against the market" points={[{ label: "SQL", x: 72, y: 14 }, { label: "Go", x: 12, y: -3 }]} />
    </>);
    for (const n of [/scores among this job's applicants/i, /criteria against the job/i, /spread across the company/i, /criteria against the company/i,
      /skills against the company/i, /salary against the market/i, /skills against the market/i]) {
      const img = screen.getByRole("img", { name: n });
      expect(img.getAttribute("aria-label")!.length).toBeGreaterThan(30);
    }
    expect(screen.getByRole("img", { name: /salary against the market/i }).getAttribute("aria-label")).toMatch(/1,?400.*above/i);
    expect(screen.getByText("Too few to compare (2)")).toBeInTheDocument();
  });

  it("a radar with fewer than three criteria is a list, not a drawing", () => {
    render(<Radar label="Criteria against the company" axes={[{ name: "A", a: 80, b: 60 }, { name: "B", a: 70, b: 65 }]} aLabel="This candidate" bLabel="Company average" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("list")).toHaveTextContent(/A.*80.*60/);
  });
});
