import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PREPAINT_SCRIPT, ThemeProvider, useTheme } from "./theme";

type Listener = (e: { matches: boolean }) => void;
function mockSystem(dark: boolean) {
  const listeners: Listener[] = [];
  const mql = {
    matches: dark, media: "(prefers-color-scheme: dark)",
    addEventListener: (_: string, l: Listener) => listeners.push(l),
    removeEventListener: (_: string, l: Listener) => listeners.splice(listeners.indexOf(l), 1),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => mql));
  window.matchMedia = globalThis.matchMedia;
  return (next: boolean) => { mql.matches = next; listeners.forEach((l) => l({ matches: next })); };
}

let api: ReturnType<typeof useTheme>;
function Probe() { api = useTheme(); return null; }

describe("theme", () => {
  afterEach(() => { vi.unstubAllGlobals(); document.documentElement.className = ""; });

  it("defaults to system and follows matchMedia", () => {
    mockSystem(true);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(api.choice).toBe("system");
    expect(api.resolved).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("follows a live system change", () => {
    const flip = mockSystem(true);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    act(() => flip(false));
    expect(api.resolved).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("an explicit choice persists and ignores the system", () => {
    const flip = mockSystem(false);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    act(() => api.setChoice("light"));
    expect(localStorage.getItem("lires.theme")).toBe("light");
    act(() => flip(true));
    expect(api.resolved).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("the pre-paint script sets the class before React", () => {
    mockSystem(false);
    localStorage.setItem("lires.theme", "dark");
    new Function(PREPAINT_SCRIPT)();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
