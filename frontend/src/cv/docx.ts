/** Word (.docx) rendering with docx-preview, loaded on demand.
 * A CV comes from a stranger, so the rendered document must be inert: no embedded HTML ("altChunk" parts become
 * iframes that would run in this origin), no scripts or plug-ins, no event handlers, and links only to the web or
 * to an email address, opened in a new window. */
const SAFE_LINK = /^(https?:|mailto:)/i;

export function makeInert(root: HTMLElement): void {
  root.querySelectorAll("iframe, frame, script, object, embed, link, meta, base, form").forEach((el) => el.remove());
  root.querySelectorAll<HTMLElement>("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value) || a.name === "srcdoc") el.removeAttribute(a.name);
    }
  });
  root.querySelectorAll("a").forEach((a) => {
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#")) return;
    if (!SAFE_LINK.test(href.trim())) { a.removeAttribute("href"); return; }
    a.setAttribute("rel", "noopener noreferrer");
    a.setAttribute("target", "_blank");
  });
}

export async function renderDocx(data: Blob, container: HTMLElement): Promise<void> {
  const { renderAsync } = await import("docx-preview");
  container.innerHTML = "";
  await renderAsync(data, container, undefined, {
    inWrapper: false, ignoreWidth: true, breakPages: true, experimental: false, renderAltChunks: false,
  });
  makeInert(container);
}
