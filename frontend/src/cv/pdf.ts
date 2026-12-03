/** pdf.js loaded on demand (its own "pdf" chunk), so pages without a CV never download it. */
export interface PdfDoc {
  numPages: number;
  /** Resolves when drawn. Aborting the signal cancels the render; the promise then rejects and can be ignored. */
  renderPage(page: number, canvas: HTMLCanvasElement, opts: { width?: number; scale?: number; signal?: AbortSignal }): Promise<void>;
}

export async function loadPdf(data: ArrayBuffer): Promise<PdfDoc> {
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  return {
    numPages: doc.numPages,
    async renderPage(n, canvas, { width, scale, signal }) {
      const page = await doc.getPage(n);
      if (signal?.aborted) throw new Error("cancelled");
      const base = page.getViewport({ scale: 1 });
      const s = width ? width / base.width : (scale ?? 1);
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: s * dpr });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      canvas.style.width = `${Math.floor(vp.width / dpr)}px`;
      canvas.style.height = `${Math.floor(vp.height / dpr)}px`;
      // pdf.js refuses a second render on a canvas that is still drawing, so a newer page or zoom cancels this one
      const task = page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp });
      const stop = () => task.cancel();
      signal?.addEventListener("abort", stop, { once: true });
      try { await task.promise; } finally { signal?.removeEventListener("abort", stop); }
    },
  };
}
