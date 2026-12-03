/** In-app CV viewer: PDF (pdf.js) and Word (docx-preview); anything else, or a failure, offers the download.
 * The paper stays white in dark mode, framed by the page ground, like a document on a desk. */
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, download } from "../api/client";
import { Button, Icon, PageSkeleton, Panel, Select } from "../ui";

export type CvSource = { kind: "me" } | { kind: "candidate"; id: number };
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const toArrayBuffer = (b: Blob): Promise<ArrayBuffer> =>
  typeof b.arrayBuffer === "function" ? b.arrayBuffer() : new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as ArrayBuffer);
    r.onerror = () => rej(r.error);
    r.readAsArrayBuffer(b);
  });

const filePath = (s: CvSource) => (s.kind === "me" ? "/me/cv" : `/candidates/${s.id}/resume`);
const kindOf = (type: string, filename: string): "pdf" | "docx" | "other" => {
  const ext = filename.toLowerCase().split(".").pop();
  if (type === PDF || (!type && ext === "pdf")) return "pdf";
  if (type === DOCX || (!type && ext === "docx")) return "docx";
  return "other";
};

type State =
  | { s: "loading" }
  | { s: "pdf"; pages: number }
  | { s: "docx" }
  | { s: "error"; message: string; canDownload: boolean };

export function CvViewer({ source, filename }: { source: CvSource; filename: string }) {
  const [state, setState] = useState<State>({ s: "loading" });
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState<"fit" | "100">("fit");
  const doc = useRef<Awaited<ReturnType<typeof import("./pdf").loadPdf>> | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const docxBox = useRef<HTMLDivElement>(null);
  const blob = useRef<Blob | null>(null);
  const id = source.kind === "me" ? "me" : source.id;

  useEffect(() => {
    let alive = true;
    setState({ s: "loading" });
    setPage(1);
    api.get(`${filePath(source)}?inline=1`, { responseType: "blob" }).then(async (r) => {
      const data = r.data as Blob;
      blob.current = data;
      const kind = kindOf(data.type, filename);
      if (kind === "pdf") {
        try {
          const { loadPdf } = await import("./pdf");
          const d = await loadPdf(await toArrayBuffer(data));
          if (!alive) return;
          doc.current = d;
          setState({ s: "pdf", pages: d.numPages });
        } catch {
          if (alive) setState({ s: "error", message: "This PDF couldn't be opened.", canDownload: true });
        }
      } else if (kind === "docx") {
        if (alive) setState({ s: "docx" });
      } else if (alive) {
        setState({ s: "error", message: "This file type can't be shown here.", canDownload: true });
      }
    }).catch((e) => {
      if (!alive) return;
      const status = e?.response?.status;
      setState(status === 403 ? { s: "error", message: "You don't have access to this CV.", canDownload: false }
        : status === 404 ? { s: "error", message: "This CV is no longer on file.", canDownload: false }
        : { s: "error", message: "The CV couldn't be loaded. Check the connection and try again.", canDownload: true });
    });
    return () => { alive = false; };
  }, [source.kind, id, filename]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state.s !== "pdf" || !doc.current || !canvas.current) return;
    const width = zoom === "fit" ? Math.min((frame.current?.clientWidth ?? 600) - 32, 900) : undefined;
    const ac = new AbortController();
    doc.current.renderPage(page, canvas.current, zoom === "fit" ? { width, signal: ac.signal } : { scale: 1, signal: ac.signal })
      .catch(() => { if (!ac.signal.aborted) setState({ s: "error", message: "This PDF couldn't be opened.", canDownload: true }); });
    return () => ac.abort();
  }, [state, page, zoom]);

  useEffect(() => {
    if (state.s !== "docx" || !docxBox.current || !blob.current) return;
    import("./docx").then(({ renderDocx }) => renderDocx(blob.current!, docxBox.current!))
      .catch(() => setState({ s: "error", message: "This Word file couldn't be opened.", canDownload: true }));
  }, [state]);

  const dl = () => download(filePath(source), filename);

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {state.s === "pdf" && <>
          <Button size="sm" variant="ghost" icon="chevron_left" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} />
          <span className="num text-sm text-ink-2">Page {page} of {state.pages}</span>
          <Button size="sm" variant="ghost" icon="chevron_right" aria-label="Next page" disabled={page >= state.pages} onClick={() => setPage((p) => p + 1)} />
          <Select aria-label="Zoom" value={zoom} onChange={(e) => setZoom(e.target.value as "fit" | "100")} className="h-8 w-[130px] text-sm">
            <option value="fit">Fit width</option><option value="100">100 %</option>
          </Select>
        </>}
        {state.s !== "error" && <Button size="sm" icon="download" className="ml-auto" onClick={dl}>Download</Button>}
      </div>
      <div ref={frame} className="min-h-0 flex-1 overflow-auto rounded-panel bg-surface-2 p-4">
        {state.s === "loading" && <PageSkeleton variant="detail" />}
        {state.s === "pdf" && <canvas ref={canvas} className="mx-auto block bg-white shadow-overlay" />}
        {state.s === "docx" && <div ref={docxBox} className="mx-auto max-w-[820px] bg-white text-[#111] shadow-overlay [&_section]:!mb-4 [&_section]:!box-border [&_section]:!max-w-full" />}
        {state.s === "error" && (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <Icon n="description" className="text-[32px] text-ink-3" />
            <p className="text-md font-medium">{state.message}</p>
            {state.canDownload && <Button icon="download" onClick={dl}>Download the file</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

const Ctx = createContext<{ open: (source: CvSource, filename: string) => void }>({ open: () => {} });

/** Rendered once in the app shell; any page opens the viewer with useCvViewer().open(source, filename). */
export function CvViewerProvider({ children }: { children: ReactNode }) {
  const [cv, setCv] = useState<{ source: CvSource; filename: string } | null>(null);
  const open = useCallback((source: CvSource, filename: string) => setCv({ source, filename }), []);
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Panel open={!!cv} onClose={() => setCv(null)} title={cv?.filename ?? "CV"} width={640}>
        {cv && <CvViewer source={cv.source} filename={cv.filename} />}
      </Panel>
    </Ctx.Provider>
  );
}

export const useCvViewer = () => useContext(Ctx);
