import { describe, expect, it } from "vitest";
import { firstName } from "./format";

describe("firstName", () => {
  it("skips titles", () => {
    expect(firstName("Dr. Noura Al-Doseri")).toBe("Noura");
    expect(firstName("Eng Ali Hasan")).toBe("Ali");
    expect(firstName("Yousef Al-Mansoori")).toBe("Yousef");
    expect(firstName(undefined)).toBeUndefined();
  });
});
