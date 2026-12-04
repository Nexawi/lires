import { QueryClient, useMutation, useQuery, useQueryClient, type Query, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { api, beforeSignOutRedirect } from "./client";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, gcTime: 10 * 60_000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});

export function clearCache(): void {
  queryClient.cancelQueries();
  queryClient.clear();
}

beforeSignOutRedirect.push(clearCache);

const fetcher = <T,>(path: string) => async () => (await api.get<T>(path)).data;

type Interval<T> = number | false | ((data: T | undefined) => number | false);

export function useApi<T>(key: readonly unknown[], path: string,
                          opts: { enabled?: boolean; refetchInterval?: Interval<T> } = {}): UseQueryResult<T> {
  const ri = opts.refetchInterval;
  return useQuery<T>({ queryKey: key, queryFn: fetcher<T>(path), enabled: opts.enabled,
                       refetchInterval: typeof ri === "function" ? (q: Query<T>) => ri(q.state.data) : ri });
}

export function useApiMutation<TBody, TRes>(method: "post" | "put" | "patch" | "delete",
                                            path: string | ((b: TBody) => string),
                                            invalidate: readonly (readonly unknown[])[]): UseMutationResult<TRes, unknown, TBody> {
  const qc = useQueryClient();
  return useMutation<TRes, unknown, TBody>({
    mutationFn: async (body: TBody) => {
      const url = typeof path === "function" ? path(body) : path;
      const r = method === "delete" ? await api.delete<TRes>(url, { data: body }) : await api[method]<TRes>(url, body);
      return r.data;
    },
    onSuccess: () => Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k }))).then(() => undefined),
  });
}

export function prefetch(key: readonly unknown[], path: string): Promise<void> {
  return queryClient.prefetchQuery({ queryKey: key, queryFn: fetcher(path) });
}
