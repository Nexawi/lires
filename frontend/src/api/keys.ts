/** Query keys, one factory per resource, so pages, prefetching and invalidation always agree. */
export const keys = {
  jobs: () => ["jobs"] as const,
  job: (id: number | string) => ["jobs", String(id)] as const,
  /** Without qs: the prefix that covers every filtered view of the job's list (use it to invalidate). */
  applicants: (jobId: number | string | null, qs?: string) =>
    (qs === undefined ? ["applicants", String(jobId ?? "all")] : ["applicants", String(jobId ?? "all"), qs]) as readonly string[],
  recent: () => ["applicants", "recent"] as const,
  candidate: (id: number | string) => ["candidate", String(id)] as const,
  application: (id: number | string) => ["application", String(id)] as const,
  compare: (ids: number[]) => ["compare", ids.join(",")] as const,
  analytics: (qs = "") => ["analytics", qs] as const,
  reports: (qs = "") => ["reports", qs] as const,
  report: (id: number | string) => ["report", String(id)] as const,
  interviews: (when: string) => ["interviews", when] as const,
  notifications: (limit: number, filter = "") => ["notifications", limit, filter] as const,
  unread: () => ["notifications", "unread"] as const,
  company: () => ["company"] as const,
  users: () => ["users"] as const,
  settings: () => ["settings"] as const,
  engine: () => ["engine-status"] as const,
  audit: () => ["audit"] as const,
  benchmarks: () => ["benchmarks"] as const,
  rubrics: (jobId: number | string | null) => ["rubrics", String(jobId ?? "")] as const,
  publicJobs: () => ["public", "jobs"] as const,
  demoAccounts: () => ["public", "demo-accounts"] as const,
  me: {
    profile: () => ["me", "profile"] as const,
    jobs: () => ["me", "jobs"] as const,
    job: (id: number | string) => ["me", "jobs", String(id)] as const,
    applications: () => ["me", "applications"] as const,
    application: (id: number | string) => ["me", "applications", String(id)] as const,
    analytics: () => ["me", "analytics"] as const,
  },
  admin: {
    companies: (filter = "") => ["admin", "companies", filter] as const,
    outbox: () => ["admin", "outbox"] as const,
  },
};
