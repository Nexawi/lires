import { keys } from "../../api/keys";
import { useApi } from "../../api/query";
import type { CandidateApplication } from "../../api/types";

const busy = (a: CandidateApplication) => a.status === "received" || a.status === "processing";

/** The candidate's applications, refreshed every 5 s only while the AI is still screening one of them. */
export function useMyApplications() {
  return useApi<{ items: CandidateApplication[] }>(keys.me.applications(), "/me/applications",
    { refetchInterval: (d) => (d?.items.some(busy) ? 5000 : false) });
}

export const isScreening = busy;
