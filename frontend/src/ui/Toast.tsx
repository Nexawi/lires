import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { cls } from "../lib/format";
import { Icon } from "./Icon";

type Toast = { id: number; msg: string; tone: "ok" | "err" | "info" };
const ToastCtx = createContext<(msg: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4200);
  }, []);
  useEffect(() => {
    const h = (e: Event) => push(String((e as CustomEvent).detail), "err");
    window.addEventListener("lires:error", h);
    return () => window.removeEventListener("lires:error", h);
  }, [push]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-6 right-6 z-[90] flex flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="flex max-w-sm items-center gap-2.5 rounded-control border border-line bg-surface px-4 py-2.5 text-base text-ink shadow-overlay">
            <Icon n={t.tone === "err" ? "error" : t.tone === "info" ? "info" : "check_circle"}
              className={cls("text-[20px]", t.tone === "err" ? "text-critical" : t.tone === "info" ? "text-accent" : "text-positive")} />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
