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
