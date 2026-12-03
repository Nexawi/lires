import { describe, expect, it, vi } from "vitest";

const renderAsync = vi.fn();
vi.mock("docx-preview", () => ({ renderAsync: (...a: unknown[]) => renderAsync(...a) }));

describe("Word CV rendering is inert (final review)", () => {
  it("never renders embedded HTML chunks and strips active content and unsafe links", async () => {
    const { renderDocx } = await import("./docx");
    renderAsync.mockImplementation(async (_b: Blob, el: HTMLElement) => {
      el.innerHTML = `<section><p>Ali</p><iframe srcdoc="<script>x</script>"></iframe><script>alert(1)</script>
        <object data="x"></object><a id="bad" href="javascript:alert(1)">bad</a><a id="ok" href="https://example.com">ok</a>
        <a id="mail" href="mailto:a@b.bh">mail</a><img id="img" src="x" onerror="alert(1)"></section>`;
    });
    const box = document.createElement("div");
    await renderDocx(new Blob(["PK"]), box);
    expect(renderAsync.mock.calls[0][3]).toMatchObject({ renderAltChunks: false });
    expect(box.querySelector("iframe, script, object, embed")).toBeNull();
    expect(box.querySelector("#bad")?.getAttribute("href")).toBeNull();
    expect(box.querySelector("#ok")).toHaveAttribute("rel", "noopener noreferrer");
    expect(box.querySelector("#ok")).toHaveAttribute("target", "_blank");
    expect(box.querySelector("#mail")).toHaveAttribute("href", "mailto:a@b.bh");
    expect(box.querySelector("#img")?.getAttribute("onerror")).toBeNull();
  });
});
