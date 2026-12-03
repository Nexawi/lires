/** Test helpers: render a page inside the app's providers with API calls answered by path. */
import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { vi } from "vitest";
import { api } from "../api/client";
import { queryClient } from "../api/query";
import { CvViewerProvider } from "../cv/CvViewer";
import { ToastProvider } from "../ui";

export type Routes_ = Record<string, unknown | ((url: string) => unknown)>;

/** Answer api.get by the longest matching path prefix. Returns the spy (calls are recorded with the full URL). */
export function mockGet(routes: Routes_) {
  return vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    const hit = Object.keys(routes).filter((k) => url.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (hit === undefined) throw Object.assign(new Error(`no mock for ${url}`), { response: { status: 404 } });
    const v = routes[hit];
    return { data: typeof v === "function" ? (v as (u: string) => unknown)(url) : v };
  });
}

export let navigateTo: (to: string) => void = () => {};
function NavGrab() { navigateTo = useNavigate(); return null; }

export function renderAt(path: string, routes: { path: string; element: ReactNode }[]) {
  queryClient.clear();
  return render(
    <QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><ToastProvider><CvViewerProvider>
      <NavGrab />
      <Routes>{routes.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}</Routes>
    </CvViewerProvider></ToastProvider></MemoryRouter></QueryClientProvider>);
}
