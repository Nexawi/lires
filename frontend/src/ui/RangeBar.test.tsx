import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RangeBar } from "./RangeBar";

describe("RangeBar", () => {
  it("pool mode names value, range and percentile", () => {
    render(<RangeBar mode="pool" label="Score" value={87} band={[60, 80]} median={70} percentile={80} />);
    expect(screen.getByLabelText("Score 87, above range 60–80, 80th percentile")).toBeInTheDocument();
    expect(screen.getByText("H")).toBeInTheDocument();
  });
  it("a missing score says so and draws no marker or flag", () => {
    const { container } = render(<RangeBar mode="pool" label="Score" value={null} band={[60, 80]} />);
    expect(screen.getByText("Not scored yet")).toBeInTheDocument();
    expect(container.querySelector("[data-marker]")).toBeNull();
    expect(screen.queryByText("H")).toBeNull();
  });
  it("too few applicants for a range: no band, no flag", () => {
    const { container } = render(<RangeBar mode="pool" label="Score" value={87} band={null} />);
    expect(screen.getByLabelText("Score 87, too few applicants for a range")).toBeInTheDocument();
    expect(container.querySelector("[data-band]")).toBeNull();
    expect(screen.queryByText("H")).toBeNull();
  });
  it("threshold mode shows the pass mark and never pool data", () => {
    const { container } = render(<RangeBar mode="threshold" label="Your score" value={62} />);
    const root = container.querySelector("[data-mode]")!;
    expect(root).toHaveAttribute("data-mode", "threshold");
    expect(screen.getByLabelText("Your score 62, pass mark 75")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/percentile|range|H|L/);
    expect((container.querySelector("[data-band]") as HTMLElement).style.left).toBe("75%");
  });
  it("comparison markers use four distinct shapes", () => {
    const { container } = render(<RangeBar mode="pool" label="Python" value={null} band={[50, 70]} hideValue
      series={[1, 2, 3, 4].map((i) => ({ value: 40 + i * 10, seriesIndex: i as 1 | 2 | 3 | 4, label: `C${i}` }))} />);
    const shapes = Array.from(container.querySelectorAll("[data-shape]")).map((e) => e.getAttribute("data-shape"));
    expect(shapes).toEqual(["circle", "square", "triangle", "diamond"]);
  });
});
