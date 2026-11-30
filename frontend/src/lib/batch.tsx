import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../api/client";
import type { Job } from "../api/types";
import { useAuth } from "./auth";

/** "Active Batch" — the job posting currently in focus across leaderboard, analytics, upload, etc. */
interface BatchCtx { jobs: Job[]; job: Job | null; loaded: boolean; setJobId: (id: number) => void; reload: () => Promise<void>; }
const Ctx = createContext<BatchCtx>(null as unknown as BatchCtx);
const KEY = "lires.activeJob";

export function BatchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [jobId, setJobIdState] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(KEY)) || null; } catch { return null; }
  });

  const reload = useCallback(async () => {
    if (!user || !["manager", "recruiter"].includes(user.role)) { setLoaded(true); return; }  // jobs are company data
    try {
      const r = await api.get("/jobs");
      setJobs(r.data.jobs);
    } finally { setLoaded(true); }
  }, [user]);

  useEffect(() => { reload(); }, [reload]);

  const setJobId = (id: number) => {
    setJobIdState(id);
    try { localStorage.setItem(KEY, String(id)); } catch { /* ignore */ }
  };

  const job = jobs.find((j) => j.job_id === jobId) || [...jobs].filter((j) => j.status === "open").sort((a, b) => (b.applicant_count || 0) - (a.applicant_count || 0))[0] || jobs[0] || null;
  return <Ctx.Provider value={{ jobs, job, loaded, setJobId, reload }}>{children}</Ctx.Provider>;
}

export const useBatch = () => useContext(Ctx);
