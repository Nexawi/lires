import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Job } from "../api/types";
import { useAuth } from "./auth";

/** The job in focus across Applicants, Benchmarks, Add CVs, etc. Jobs come from the shared cache. */
interface BatchCtx { jobs: Job[]; job: Job | null; loaded: boolean; setJobId: (id: number) => void; reload: () => Promise<void>; }
const Ctx = createContext<BatchCtx>(null as unknown as BatchCtx);
const KEY = "lires.activeJob";

export function BatchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const staff = !!user && ["manager", "recruiter"].includes(user.role);
  const q = useApi<{ jobs: Job[] }>(keys.jobs(), "/jobs", { enabled: staff });
  const [jobId, setJobIdState] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(KEY)) || null; } catch { return null; }
  });
  const jobs = q.data?.jobs ?? [];

  const setJobId = (id: number) => {
    setJobIdState(id);
    try { localStorage.setItem(KEY, String(id)); } catch { /* ignore */ }
  };
  const reload = useCallback(() => queryClient.invalidateQueries({ queryKey: keys.jobs() }), []);

  const job = jobs.find((j) => j.job_id === jobId)
    || [...jobs].filter((j) => j.status === "open").sort((a, b) => (b.applicant_count || 0) - (a.applicant_count || 0))[0]
    || jobs[0] || null;
  return <Ctx.Provider value={{ jobs, job, loaded: !staff || !q.isPending, setJobId, reload }}>{children}</Ctx.Provider>;
}

export const useBatch = () => useContext(Ctx);
