import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { CvViewer } from "./CvViewer";

const loadPdf = vi.fn();
const renderDocx = vi.fn();
vi.mock("./pdf", () => ({ loadPdf: (...a: unknown[]) => loadPdf(...a) }));
vi.mock("./docx", () => ({ renderDocx: (...a: unknown[]) => renderDocx(...a) }));

const blob = (type: string) => new Blob(["x"], { type });
const httpError = (status: number) => Object.assign(new Error(String(status)), { response: { status } });

describe("CvViewer", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows a skeleton while loading", () => {
    vi.spyOn(client.api, "get").mockReturnValue(new Promise(() => {}));
    render(<CvViewer source={{ kind: "me" }} filename="cv.pdf" />);
    expect(screen.getByText("Loading").closest("[aria-busy]")).toBeInTheDocument();
  });

  it("renders a PDF page by page", async () => {
    const get = vi.spyOn(client.api, "get").mockResolvedValue({ data: blob("application/pdf") });
    loadPdf.mockResolvedValue({ numPages: 2, renderPage: vi.fn(async () => undefined) });  // an own implementation survives restoreAllMocks
    render(<CvViewer source={{ kind: "candidate", id: 7 }} filename="cv.pdf" />);
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/candidates/7/resume?inline=1", { responseType: "blob" });
  });

  it("renders a Word document", async () => {
    vi.spyOn(client.api, "get").mockResolvedValue({
      data: blob("application/vnd.openxmlformats-officedocument.wordprocessingml.document") });
    renderDocx.mockResolvedValue(undefined);
    render(<CvViewer source={{ kind: "me" }} filename="cv.docx" />);
    await waitFor(() => expect(renderDocx).toHaveBeenCalledTimes(1));
  });

  it("an unsupported type offers the download", async () => {
    vi.spyOn(client.api, "get").mockResolvedValue({ data: blob("application/msword") });
    const download = vi.spyOn(client, "download").mockResolvedValue(undefined);
    render(<CvViewer source={{ kind: "me" }} filename="cv.doc" />);
    expect(await screen.findByText("This file type can't be shown here.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(download).toHaveBeenCalledWith("/me/cv", "cv.doc");
  });

  it("a missing file says so", async () => {
    vi.spyOn(client.api, "get").mockRejectedValue(httpError(404));
    render(<CvViewer source={{ kind: "candidate", id: 3 }} filename="cv.pdf" />);
    expect(await screen.findByText("This CV is no longer on file.")).toBeInTheDocument();
    expect(screen.queryByText("Loading")).toBeNull();
  });

  it("no access: message and no download", async () => {
    vi.spyOn(client.api, "get").mockRejectedValue(httpError(403));
    render(<CvViewer source={{ kind: "candidate", id: 3 }} filename="cv.pdf" />);
    expect(await screen.findByText("You don't have access to this CV.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();
  });

  it("a corrupt PDF offers the download", async () => {
    vi.spyOn(client.api, "get").mockResolvedValue({ data: blob("application/pdf") });
    loadPdf.mockRejectedValue(new Error("Invalid PDF structure"));
    render(<CvViewer source={{ kind: "me" }} filename="cv.pdf" />);
    expect(await screen.findByText("This PDF couldn't be opened.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download/ })).toBeInTheDocument();
  });
});

describe("CvViewer page changes (final review)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("a quick second page change cancels the render in progress instead of failing", async () => {
    vi.spyOn(client.api, "get").mockResolvedValue({ data: blob("application/pdf") });
    const signals: AbortSignal[] = [];
    // like pdf.js: a second render on the same canvas while one is running is an error, unless the first was cancelled
    let running = false;
    const renderPage = vi.fn((_n: number, _c: HTMLCanvasElement, opts: { signal?: AbortSignal }) => {
      if (running) return Promise.reject(new Error("Cannot use the same canvas during multiple render() operations"));
      running = true;
      if (opts.signal) signals.push(opts.signal);
      return new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => { running = false; resolve(); }, 50);
        opts.signal?.addEventListener("abort", () => { clearTimeout(t); running = false; reject(new Error("cancelled")); });
      });
    });
    loadPdf.mockResolvedValue({ numPages: 3, renderPage });
    render(<CvViewer source={{ kind: "me" }} filename="cv.pdf" />);
    await screen.findByText("Page 1 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("Page 3 of 3");
    await new Promise((r) => setTimeout(r, 120));
    expect(screen.queryByText("This PDF couldn't be opened.")).toBeNull();
    expect(signals.slice(0, -1).every((s) => s.aborted)).toBe(true);
  });
});
