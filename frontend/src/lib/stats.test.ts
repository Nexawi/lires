import { describe, expect, it } from "vitest";
import { onsetIndex, ordinal, percentile, poolStats, rangeFlag } from "./stats";

describe("pool statistics", () => {
  it("quartiles by linear interpolation", () => {
    expect(poolStats([50, 60, 70, 80, 90])).toEqual({ n: 5, p25: 60, median: 70, p75: 80 });
  });
  it("too few values give no range", () => {
    expect(poolStats([70, 80, 90])).toBeNull();
    expect(poolStats([70, null as unknown as number, 80, 90])).toBeNull();
  });
  it("percentile is the share of the pool at or below the value", () => {
    expect(percentile(87, [50, 60, 70, 80, 90])).toBe(80);
    expect(percentile(90, [50, 60, 70, 80, 90])).toBe(100);
  });
  it("flags only outside the range", () => {
    expect(rangeFlag(87, [60, 80])).toBe("H");
    expect(rangeFlag(55, [60, 80])).toBe("L");
    expect(rangeFlag(70, [60, 80])).toBeNull();
    expect(rangeFlag(null, [60, 80])).toBeNull();
    expect(rangeFlag(87, null)).toBeNull();
  });
  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 80].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "80th"]);
  });
});


describe("onsetIndex", () => {
  it("marks the latest week whose count changed by more than half", () => {
    expect(onsetIndex([2, 3, 2, 8, 3, 4, 2, 6])).toBe(7);
    expect(onsetIndex([4, 4, 5, 4])).toBeNull();
    expect(onsetIndex([0, 0, 3, 3])).toBe(2);
    expect(onsetIndex([5])).toBeNull();
  });
});
