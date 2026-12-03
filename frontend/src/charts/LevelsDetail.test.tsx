import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiffTooltip } from "./LevelsDetail";

describe("levels in detail tooltip", () => {
  it("names each value by its own series, even when another person's value is missing", () => {
    // recharts drops null entries from the payload, so the second entry here belongs to the third person
    render(<DiffTooltip label="Market median" names={["Ali", "Sara", "Huda"]} payload={[{ dataKey: "p0", value: 4 }, { dataKey: "p2", value: -3 }]} />);
    expect(screen.getByText(/Huda: −3|Huda: -3/)).toBeInTheDocument();
    expect(screen.queryByText(/Sara/)).toBeNull();
  });
});
