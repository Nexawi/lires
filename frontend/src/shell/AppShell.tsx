import { ReactNode, useCallback, useEffect, useState } from "react";
import { queryClient } from "../api/query";
import { AccountBanners } from "../components/AccountBanners";
import { CvViewerProvider } from "../cv/CvViewer";
import { Sidebar } from "./Sidebar";

const KEY = "lires.sidebar";
const NARROW = "(max-width: 1179px)";

/** One shell for every role: sidebar on the left, the page in a 1320 px column. The sidebar collapses to an icon
 * rail on request (remembered) or automatically below 1180 px unless the user expanded it. */
/** Reload every piece of data on screen (and mark the rest stale) without reloading the app, so nothing typed or
 * opened is lost. Used by the sidebar's Refresh button and by F5 / Ctrl+R; Shift+F5 / Ctrl+Shift+R still reload the app. */
export const refreshAll = () => queryClient.invalidateQueries();

export function AppShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const soft = (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) && !e.shiftKey;
      if (!soft) return;
      e.preventDefault();
      refreshAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [stored, setStored] = useState<string | null>(() => { try { return localStorage.getItem(KEY); } catch { return null; } });
  const [narrow, setNarrow] = useState(() => !!window.matchMedia?.(NARROW).matches);
  useEffect(() => {
    const mql = window.matchMedia?.(NARROW);
    if (!mql) return;
    const on = (e: { matches: boolean }) => setNarrow(e.matches);
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  const collapsed = stored === "collapsed" || (stored !== "expanded" && narrow);
  const toggle = useCallback(() => {
    const next = collapsed ? "expanded" : "collapsed";
    setStored(next);
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
  }, [collapsed]);

  return (
    <CvViewerProvider>
    <div className="flex min-h-screen bg-bg">
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1320px] px-8 py-7">
          <AccountBanners />
          {children}
        </div>
      </main>
    </div>
    </CvViewerProvider>
  );
}
