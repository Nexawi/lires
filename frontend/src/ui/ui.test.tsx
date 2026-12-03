import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button, Panel, Skeleton, Table, Truncate, type Column } from "./index";

type Row = { id: number; name: string; score: number };
const rows: Row[] = [{ id: 1, name: "Sara", score: 87 }, { id: 2, name: "Omar", score: 64 }];
const cols: Column<Row>[] = [
  { id: "name", header: "Candidate", cell: (r) => r.name },
  { id: "score", header: "Score", cell: (r) => r.score, sortable: true, align: "right" },
];

describe("primitives", () => {
  it("Skeleton is announced and respects reduced motion", () => {
    render(<Skeleton w={120} h={12} />);
    const el = screen.getByText("Loading").closest("[aria-busy]")!;
    expect(el).toHaveAttribute("aria-busy", "true");
    expect(el.innerHTML).toContain("motion-reduce:animate-none");
  });

  it("Table sortable header calls onSort and sets aria-sort", () => {
    const onSort = vi.fn();
    render(<Table columns={cols} rows={rows} rowKey={(r) => r.id} sort={{ id: "score", dir: "desc" }} onSort={onSort}
                  empty="None" />);
    const th = screen.getByRole("columnheader", { name: /Score/ });
    expect(th).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button", { name: /Score/ }));
    expect(onSort).toHaveBeenCalledWith({ id: "score", dir: "asc" });
  });

  it("Table loading renders skeleton rows and no data rows", () => {
    const { container } = render(<Table columns={cols} rows={rows} rowKey={(r) => r.id} loading skeletonRows={4} empty="None" />);
    expect(screen.queryByText("Sara")).toBeNull();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(4);  // hidden from screen readers; tbody is aria-busy
    expect(container.querySelector("tbody")).toHaveAttribute("aria-busy", "true");
  });

  it("Panel closes on Esc and restores focus to the opener", () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Open</button>
        <Panel open={open} onClose={() => setOpen(false)} title="Details"><button>Inside</button></Panel></>;
    }
    render(<Host />);
    const opener = screen.getByText("Open");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("dialog", { name: "Details" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("Truncate keeps the full text available", () => {
    const long = "Mohammed Abdulrahman Al-Khalifa ".repeat(4).trim();
    render(<Truncate text={long} />);
    const el = screen.getByText(long);
    expect(el).toHaveAttribute("title", long);
    expect(el.className).toContain("truncate");
  });

  it("Button busy keeps its label, is disabled and announced", () => {
    render(<Button busy>Save rubric</Button>);
    const b = screen.getByRole("button", { name: /Save rubric/ });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("aria-busy", "true");
  });
});

describe("overlays keep focus while the page behind re-renders (final review)", () => {
  it("typing in a dialog field whose state lives in the parent keeps focus in that field", async () => {
    const { useState } = await import("react");
    const { Dialog } = await import("./Dialog");
    function Host() {
      const [v, setV] = useState({ a: "", b: "" });
      return <Dialog open onClose={() => {}} title="Edit">
        <input aria-label="A" value={v.a} onChange={(e) => setV({ ...v, a: e.target.value })} />
        <input aria-label="B" value={v.b} onChange={(e) => setV({ ...v, b: e.target.value })} />
      </Dialog>;
    }
    render(<Host />);
    const b = screen.getByLabelText("B");
    b.focus();
    fireEvent.change(b, { target: { value: "x" } });
    fireEvent.change(b, { target: { value: "xy" } });
    expect(document.activeElement).toBe(screen.getByLabelText("B"));
  });
});

describe("long titles (final review)", () => {
  it("a panel title keeps its full text in a tooltip", () => {
    const long = "A very long candidate name that will not fit in the panel header at all, really";
    render(<Panel open onClose={() => {}} title={long}><p>x</p></Panel>);
    expect(screen.getByRole("heading", { name: long })).toHaveAttribute("title", long);
  });
});
