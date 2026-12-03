import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokenStore } from "./client";
import { clearCache, queryClient, useApi, useApiMutation } from "./query";

function Jobs() {
  const q = useApi<{ items: string[] }>(["jobs"], "/jobs");
  return <div>{q.data ? q.data.items.join(",") : "loading"}</div>;
}
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

describe("cached data layer", () => {
  beforeEach(() => queryClient.clear());
  afterEach(() => vi.restoreAllMocks());

  it("useApi caches across remounts", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: { items: ["a"] } });
    const first = wrap(<Jobs />);
    await screen.findByText("a");
    first.unmount();
    wrap(<Jobs />);
    await screen.findByText("a");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("clearCache empties every query", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: ["a"] } });
    wrap(<Jobs />);
    await screen.findByText("a");
    clearCache();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("logout clears the cache before navigation", async () => {
    const { AuthProvider, useAuth } = await import("../lib/auth");
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: ["a"] } });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, pathname: "/jobs" });
    let sizeAtAssign = -1;
    assign.mockImplementation(() => { sizeAtAssign = queryClient.getQueryCache().getAll().length; });
    let logout = () => {};
    function Grab() { logout = useAuth().logout; return null; }
    wrap(<AuthProvider><Grab /><Jobs /></AuthProvider>);
    await screen.findByText("a");
    tokenStore.set("t");
    act(() => logout());
    expect(sizeAtAssign).toBe(0);
    expect(tokenStore.get()).toBeNull();
    vi.unstubAllGlobals();
  });

  it("401 clears the cache before redirecting to sign-in", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: ["a"] } });
    wrap(<Jobs />);
    await screen.findByText("a");
    let sizeAtAssign = -1;
    const assign = vi.fn(() => { sizeAtAssign = queryClient.getQueryCache().getAll().length; });
    vi.stubGlobal("location", { ...window.location, assign, pathname: "/jobs" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rejected = (api.interceptors.response as any).handlers[0].rejected;
    await expect(rejected({ response: { status: 401 }, config: { url: "/jobs" } })).rejects.toBeTruthy();
    expect(assign).toHaveBeenCalledWith("/login");
    expect(sizeAtAssign).toBe(0);
    vi.unstubAllGlobals();
  });

  it("useApiMutation invalidates the given keys", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: ["a"] } });
    vi.spyOn(api, "post").mockResolvedValue({ data: { ok: true } });
    let mutate: (b: { title: string }) => Promise<unknown> = async () => undefined;
    function Create() {
      mutate = useApiMutation<{ title: string }, { ok: boolean }>("post", "/jobs", [["jobs"]]).mutateAsync;
      return null;
    }
    wrap(<><Jobs /><Create /></>);
    await screen.findByText("a");
    await act(async () => { await mutate({ title: "x" }); });
    await waitFor(() => expect(queryClient.getQueryState(["jobs"])?.isInvalidated
      || (api.get as unknown as { mock: { calls: unknown[] } }).mock.calls.length > 1).toBeTruthy());
  });
});
