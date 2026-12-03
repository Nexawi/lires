import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import { useAuth } from "../lib/auth";
import { dateTime, engineLabel, fmt } from "../lib/format";
import { Button, type Column, ErrorState, Field, Input, PageHeader, Section, SkeletonText, StatusBadge, Table, Truncate, useToast } from "../ui";

/** Everyone: their own account. Managers: market salary references and the activity log. Admin: the AI engine and data. */
export default function SettingsPage() {
  const { can } = useAuth();
  const admin = can("admin");
  const manager = can("manager");
  return (
    <div className="max-w-[1040px]">
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-12">
        <Account />
        {admin && <System />}
        {manager && <SalaryReferences />}
        {(admin || manager) && <ActivityLog />}
      </div>
    </div>
  );
}

function Account() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [busy, setBusy] = useState("");
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); } };
  return (
    <Section title="Your account" aside={user ? `${user.name} · ${user.email}` : undefined}>
      <div className="flex flex-col divide-y divide-line rounded-panel border border-line bg-surface">
        <label className="flex items-start gap-3 px-5 py-4">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]" disabled={busy === "notify"} checked={!!user?.notify_email}
            onChange={(e) => run("notify", async () => { await api.put("/auth/me", { notify_email: e.target.checked }); await refresh(); toast(e.target.checked ? "Email notifications on" : "Email notifications off"); })} />
          <span><span className="block text-base">Email me about new applicants, scores and interview replies</span>
            <span className="text-sm text-ink-3">They always appear in LIRES as notifications.</span></span>
        </label>
        <form className="grid items-end gap-4 px-5 py-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault();
          run("pw", async () => { await api.post("/auth/change-password", pw); setPw({ current_password: "", new_password: "" }); toast("Password changed"); }); }}>
          <Field label="Current password">{(id) => <Input id={id} type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />}</Field>
          <Field label="New password (8 characters or more)">{(id) => <Input id={id} type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />}</Field>
          <Button type="submit" busy={busy === "pw"} disabled={!pw.current_password || pw.new_password.length < 8}>Change password</Button>
        </form>
      </div>
    </Section>
  );
}

type Sys = { llm: { model: string; url: string; temperature: number; fallback_enabled: boolean; reachable: boolean; model_available: boolean };
  database: { dialect: string; is_supabase: boolean; last_evaluation: string | null; row_counts: Record<string, number> } };

function System() {
  const toast = useToast();
  const q = useApi<Sys>(keys.settings(), "/settings");
  const [form, setForm] = useState({ OLLAMA_MODEL: "", OLLAMA_URL: "", LLM_TEMPERATURE: 0.1, LLM_FALLBACK: true });
  const [test, setTest] = useState<{ engine: string; latency_ms: number } | null>(null);
  const [busy, setBusy] = useState("");
  const s = q.data;
  useEffect(() => { if (s) setForm({ OLLAMA_MODEL: s.llm.model, OLLAMA_URL: s.llm.url, LLM_TEMPERATURE: s.llm.temperature, LLM_FALLBACK: s.llm.fallback_enabled }); }, [s]);
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); } };
  if (q.isError) return <ErrorState message="Settings couldn't be loaded." onRetry={() => q.refetch()} />;
  if (!s) return <Section title="AI engine"><SkeletonText lines={5} /></Section>;
  const ok = s.llm.reachable && s.llm.model_available;
  return (
    <>
      <Section title="AI engine" aside={ok ? <StatusBadge status="hired" label="Model online" /> : <StatusBadge status="hold" label="Using the rule-based backup" />}>
        <div className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5">
          {!ok && <p className="text-base text-ink-2">The model can't be reached, so new applications are scored by the rule-based backup until it's back.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Model">{(id) => <Input id={id} value={form.OLLAMA_MODEL} onChange={(e) => setForm({ ...form, OLLAMA_MODEL: e.target.value })} />}</Field>
            <Field label="Model server address">{(id) => <Input id={id} value={form.OLLAMA_URL} onChange={(e) => setForm({ ...form, OLLAMA_URL: e.target.value })} />}</Field>
            <Field label={`Creativity: ${form.LLM_TEMPERATURE}`} hint="Lower gives steadier scores">{(id, d) =>
              <input id={id} aria-describedby={d} type="range" min={0} max={1} step={0.05} value={form.LLM_TEMPERATURE} className="h-9 w-full accent-[rgb(var(--accent))]"
                onChange={(e) => setForm({ ...form, LLM_TEMPERATURE: Number(e.target.value) })} />}</Field>
            <label className="flex items-center gap-2.5 self-center text-base"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={form.LLM_FALLBACK}
              onChange={(e) => setForm({ ...form, LLM_FALLBACK: e.target.checked })} />Use the rule-based backup when the model is down</label>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {test && <span className="mr-auto text-sm text-ink-2">{engineLabel(test.engine)} answered in <span className="num">{fmt(test.latency_ms / 1000, 1)}</span> s</span>}
            <Button busy={busy === "test"} onClick={() => run("test", async () => { setTest((await api.post("/settings/test-llm")).data); q.refetch(); })}>Test connection</Button>
            <Button variant="primary" busy={busy === "save"} onClick={() => run("save", async () => { queryClient.setQueryData(keys.settings(), (await api.put("/settings", form)).data); toast("Settings saved"); })}>Save</Button>
          </div>
        </div>
      </Section>
      <Section title="Platform data" aside={`${s.database.is_supabase ? "Supabase PostgreSQL" : s.database.dialect} · last scoring ${dateTime(s.database.last_evaluation)}`}>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1.5 rounded-panel border border-line bg-surface px-5 py-4 text-base sm:grid-cols-4">
          {Object.entries(s.database.row_counts).map(([t, n]) => <div key={t} className="flex justify-between gap-3"><dt className="truncate capitalize text-ink-2">{t.replace(/_/g, " ")}</dt><dd className="num">{fmt(n, 0)}</dd></div>)}
        </dl>
      </Section>
    </>
  );
}

type Bench = { benchmark_id: number; job_title: string; skill_name: string | null; p25_salary: number | null; avg_salary: number | null; p75_salary: number | null; fetched_at: string };

function SalaryReferences() {
  const toast = useToast();
  const q = useApi<{ items: Bench[] }>(keys.benchmarks(), "/benchmarks");
  const [busy, setBusy] = useState(false);
  const rows = (q.data?.items ?? []).filter((b) => !b.skill_name && b.avg_salary);
  const columns: Column<Bench>[] = [
    { id: "role", header: "Role", cell: (b) => <Truncate text={b.job_title} max="320px" /> },
    { id: "range", header: "Low · typical · high (BHD a month)", align: "right", cell: (b) => `${fmt(b.p25_salary, 0)} · ${fmt(b.avg_salary, 0)} · ${fmt(b.p75_salary, 0)}` },
    { id: "at", header: "Updated", align: "right", hideBelow: 1024, cell: (b) => dateTime(b.fetched_at) },
  ];
  return (
    <Section title="Market salary references" aside={<Button size="sm" variant="ghost" icon="refresh" busy={busy} onClick={async () => {
      setBusy(true);
      try { const r = await api.post("/benchmarks/refresh"); toast(`Updated ${r.data.refreshed} roles`); q.refetch(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); }
    }}>Update</Button>}>
      <p className="mb-3 text-sm text-ink-2">Used when a CV gives no expected salary, and for the market band in Benchmarks.</p>
      <Table columns={columns} rows={rows} rowKey={(b) => b.benchmark_id} loading={q.isPending} caption="Market salary references" empty={<p className="text-base text-ink-2">No references yet.</p>} />
    </Section>
  );
}

type AuditRow = { audit_id: number; created_at: string; user_name: string; action: string; details: Record<string, unknown> | null };
const WORDS: Record<string, string> = { erase: "erased", rescore: "re-scored", finalize: "finalized" };
const pretty = (a: string) => {
  const t = a.split(".").slice(-1)[0].replace(/_/g, " ");
  const subject = a.includes(".") ? a.split(".")[0].replace(/_/g, " ") : "";
  const s = `${subject} ${WORDS[t] || t}`.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const details = (d: AuditRow["details"]) => d && typeof d === "object"
  ? Object.entries(d).filter(([, v]) => v !== null && v !== "" && typeof v !== "object").slice(0, 3).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ") : "";

function ActivityLog() {
  const q = useApi<{ items: AuditRow[] }>(keys.audit(), "/audit?limit=60");
  const columns: Column<AuditRow>[] = [
    { id: "at", header: "When", cell: (a) => <span className="num whitespace-nowrap">{dateTime(a.created_at)}</span> },
    { id: "who", header: "Who", cell: (a) => <Truncate text={a.user_name || "System"} max="180px" /> },
    { id: "what", header: "Action", cell: (a) => <span className={a.action.includes("fail") || a.action.includes("erase") ? "text-critical" : undefined}>{pretty(a.action)}</span> },
    { id: "det", header: "Details", hideBelow: 1024, cell: (a) => <Truncate text={details(a.details) || "—"} className="text-sm text-ink-2" max="380px" /> },
  ];
  return (
    <Section title="Activity log" aside="Latest 60 actions. Entries can't be edited.">
      <Table columns={columns} rows={q.data?.items ?? []} rowKey={(a) => a.audit_id} loading={q.isPending} caption="Activity log" empty={<p className="text-base text-ink-2">Nothing recorded yet.</p>} />
    </Section>
  );
}
