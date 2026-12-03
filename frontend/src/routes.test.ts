import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api/client";
import { keys } from "./api/keys";
import { queryClient } from "./api/query";
import { routePrefetch } from "./routes";

describe("sidebar prefetch", () => {
  afterEach(() => { vi.restoreAllMocks(); queryClient.clear(); });

  it("warms the same cache entries the pages read first", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: [], jobs: [] } });
    routePrefetch["/admin/companies"]();
    routePrefetch["/me/jobs"]();
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(keys.admin.companies("pending"))).toBeDefined();
      expect(queryClient.getQueryData(keys.me.jobs())).toBeDefined();
    });
    expect(vi.mocked(api.get).mock.calls.map(([u]) => u)).not.toContain("/reports");
    routePrefetch["/reports"]();
    expect(vi.mocked(api.get).mock.calls.map(([u]) => u)).not.toContain("/reports");
  });
});
