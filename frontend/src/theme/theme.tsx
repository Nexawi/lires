/** Light / dark / system theme. "system" follows Windows (or the browser) live; an explicit choice is remembered
 * in localStorage `lires.theme`. PREPAINT_SCRIPT runs inline in index.html before React so the desktop app never
 * flashes the wrong theme at start. */
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";
type Resolved = "light" | "dark";
const KEY = "lires.theme";
const QUERY = "(prefers-color-scheme: dark)";

export { PREPAINT_SCRIPT } from "./prepaint";

const readChoice = (): ThemeChoice => {
  try {
    const c = localStorage.getItem(KEY);
    return c === "light" || c === "dark" ? c : "system";
  } catch { return "system"; }
};
const systemDark = () => typeof window !== "undefined" && !!window.matchMedia?.(QUERY).matches;

interface ThemeCtx { choice: ThemeChoice; resolved: Resolved; setChoice: (c: ThemeChoice) => void }
const Ctx = createContext<ThemeCtx>({ choice: "system", resolved: "light", setChoice: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [sysDark, setSysDark] = useState<boolean>(systemDark);

  useEffect(() => {
    const mql = window.matchMedia?.(QUERY);
    if (!mql) return;
    const on = (e: { matches: boolean }) => setSysDark(e.matches);
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);

  const resolved: Resolved = choice === "system" ? (sysDark ? "dark" : "light") : choice;
  useEffect(() => { document.documentElement.classList.toggle("dark", resolved === "dark"); }, [resolved]);

  const setChoice = useCallback((c: ThemeChoice) => {
    setChoiceState(c);
    try { if (c === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* private mode */ }
  }, []);

  return <Ctx.Provider value={{ choice, resolved, setChoice }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
