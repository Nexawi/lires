import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import { PageHeader } from "../components/Shell";
import { ErrorBox, Icon, Loading, SectionTitle, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { cls, dateTime, engineLabel, fmt } from "../lib/format";

/** Company staff see their own account (plus, for managers, salary references and the activity log).
 *  Only the platform administrator sees system configuration. */
export default function SettingsPage() {
  const { can } = useAuth();
  const admin = can("admin");
  const manager = can("manager");
  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader title="Settings" />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-space-lg items-start">
        <AccountCard />
        {admin && <SystemCard />}
        {manager && <SalaryReferences />}
      </div>
      {(admin || manager) && <ActivityLog />}
    </div>
  );
}

function AccountCard() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [busy, setBusy] = useState("");
  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy(k);
    try { await fn(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  };
  return (
    <div className="card flex flex-col gap-space-md">
      <SectionTitle icon="person" title="Your account" sub={user ? `${user.name} · ${user.email}` : undefined} />
      <label className="flex items-center justify-between gap-space-md p-space-sm rounded-lg bg-surface-container-lowest">
        <span><span className="text-body-md text-on-surface block">Email notifications</span>
          <span className="text-body-sm text-on-surface-variant">New applicants, scores and interview replies are always shown in the app; turn this off to stop the emails.</span></span>
        <input type="checkbox" className="w-5 h-5 accent-primary-container" disabled={busy === "notify"} checked={!!user?.notify_email}
          onChange={(e) => run("notify", async () => { await api.put("/auth/me", { notify_email: e.target.checked }); await refresh();
            toast(e.target.checked ? "Email notifications on" : "Email notifications off"); })} />
      </label>
      <span className="label">Change password</span>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
        <input className="input" type="password" autoComplete="current-password" placeholder="Current password" value={pw.current_password}
          onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
        <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw.new_password}
          onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
      </div>
      <button className="btn-secondary self-end" disabled={!!busy || pw.new_password.length < 8}
        onClick={() => run("pw", async () => { await api.post("/auth/change-password", pw); setPw({ current_password: "", new_password: "" }); toast("Password updated"); })}>
        {busy === "pw" ? <Spinner /> : <Icon n="lock_reset" />}Update password</button>
    </div>
  );
}

function SystemCard() {
  const toast = useToast();
  const [s, setS] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [test, setTest] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = () => api.get("/settings").then((r) => {
    setS(r.data);
    setForm({ OLLAMA_MODEL: r.data.llm.model, OLLAMA_URL: r.data.llm.url, LLM_TEMPERATURE: r.data.llm.temperature, LLM_FALLBACK: r.data.llm.fallback_enabled });
  }).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); }, []);
  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy(k);
    try { await fn(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  };
  if (error) return <ErrorBox msg={error} />;
  if (!s) return <div className="card"><Loading /></div>;
  const llm = s.llm, db = s.database;
  const ok = llm.reachable && llm.model_available;
  return (
    <div className="card flex flex-col gap-space-md">
      <SectionTitle icon="neurology" title="AI evaluation" sub="The model that reads CVs and scores them against each job's criteria."
        right={<span className={cls("chip", ok ? "chip-emerald" : "chip-amber")}>{ok ? "AI model online" : "Using rule-based backup"}</span>} />
      {!ok && <p className="text-body-sm text-on-surface-variant">The AI model is not reachable, so new applications are scored by the rule-based backup until it is back.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
        <label className="flex flex-col gap-1"><span className="label">Model</span><input className="input font-mono" value={form.OLLAMA_MODEL} onChange={(e) => setForm({ ...form, OLLAMA_MODEL: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className="label">Model server address</span><input className="input font-mono" value={form.OLLAMA_URL} onChange={(e) => setForm({ ...form, OLLAMA_URL: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className="label">Creativity: {form.LLM_TEMPERATURE}</span>
          <input type="range" min={0} max={1} step={0.05} value={form.LLM_TEMPERATURE} onChange={(e) => setForm({ ...form, LLM_TEMPERATURE: Number(e.target.value) })} /></label>
        <label className="flex items-center gap-space-sm mt-5"><input type="checkbox" className="w-4 h-4 accent-primary-container" checked={!!form.LLM_FALLBACK} onChange={(e) => setForm({ ...form, LLM_FALLBACK: e.target.checked })} />
          <span className="text-body-sm">Use the rule-based backup when the model is down</span></label>
      </div>
      <div className="flex gap-space-sm justify-end">
        <button className="btn-secondary" disabled={!!busy} onClick={() => run("test", async () => { const r = await api.post("/settings/test-llm"); setTest(r.data); load(); })}>
          {busy === "test" ? <Spinner /> : <Icon n="science" />}Test connection</button>
        <button className="btn-primary" disabled={!!busy} onClick={() => run("save", async () => { const r = await api.put("/settings", form); setS(r.data); toast("Settings saved"); })}>
          {busy === "save" ? <Spinner className="text-white" /> : <Icon n="save" />}Save</button>
      </div>
      {test && <p className="text-body-sm"><span className={test.engine.startsWith("Ollama") ? "text-secondary" : "text-tertiary"}>{engineLabel(test.engine)}</span> answered in {fmt(test.latency_ms / 1000, 1)} s.</p>}
      <div className="h-px bg-surface-container-high" />
      <SectionTitle icon="database" tone="text-secondary" title="Platform data" sub={`Database: ${db.is_supabase ? "Supabase PostgreSQL" : db.dialect} · last evaluation ${dateTime(db.last_evaluation)}`} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-space-sm">
        {Object.entries(db.row_counts as Record<string, number>).map(([t, n]) => (
          <div key={t} className="bg-surface-container-lowest rounded-lg p-space-sm"><div className="text-label-sm text-outline truncate capitalize">{t.replace(/_/g, " ")}</div>
            <div className="font-mono text-label-lg text-on-surface">{fmt(n, 0)}</div></div>
        ))}
      </div>
    </div>
  );
}

function SalaryReferences() {
  const toast = useToast();
  const [bench, setBench] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get("/benchmarks").then((r) => setBench(r.data.items)).catch(() => setBench([]));
  useEffect(() => { load(); }, []);
  return (
    <div className="card flex flex-col gap-space-md">
      <SectionTitle icon="finance" tone="text-tertiary" title="Market salary references" sub="Monthly salaries used when a CV states no expected salary."
        right={<button className="btn-secondary h-8 text-body-sm" disabled={busy}
          onClick={async () => { setBusy(true); try { const r = await api.post("/benchmarks/refresh"); toast(`Updated ${r.data.refreshed} roles`); await load(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); } }}>
          {busy ? <Spinner /> : <Icon n="refresh" className="text-sm" />}Update</button>} />
      {!bench ? <Loading /> : <div className="max-h-72 overflow-y-auto"><table className="w-full text-body-sm">
        <thead><tr className="bg-surface-container-lowest"><th className="th">Role</th><th className="th">Low · typical · high (BHD)</th><th className="th">Updated</th></tr></thead>
        <tbody>{bench.filter((b) => !b.skill_name && b.avg_salary).map((b) => (
          <tr key={b.benchmark_id} className="hover:bg-surface-container/50">
            <td className="td font-semibold">{b.job_title}</td>
            <td className="td font-mono text-label-md">{fmt(b.p25_salary, 0)} · {fmt(b.avg_salary, 0)} · {fmt(b.p75_salary, 0)}</td>
            <td className="td text-label-sm text-outline">{dateTime(b.fetched_at)}</td></tr>))}</tbody></table></div>}
    </div>
  );
}

const ACTION_WORDS: Record<string, string> = { erase: "erased", rescore: "re-scored", finalize: "finalized" };
const prettyAction = (a: string) => {
  const t = a.split(".").slice(-1)[0].replace(/_/g, " ");
  const subject = a.includes(".") ? a.split(".")[0].replace(/_/g, " ") : "";
  const s = `${subject} ${ACTION_WORDS[t] || t}`.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const prettyDetails = (d: any) => d && typeof d === "object"
  ? Object.entries(d).filter(([, v]) => v !== null && v !== "" && typeof v !== "object").slice(0, 3).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ")
  : "";

function ActivityLog() {
  const [audit, setAudit] = useState<any[] | null>(null);
  useEffect(() => { api.get("/audit?limit=60").then((r) => setAudit(r.data.items)).catch(() => setAudit([])); }, []);
  if (!audit || audit.length === 0) return null;
  return (
    <div className="card flex flex-col gap-space-md">
      <SectionTitle icon="shield" tone="text-tertiary" title="Activity log" sub="The latest 60 actions, with who did them and when. Entries cannot be edited." />
      <div className="max-h-96 overflow-y-auto"><table className="w-full text-body-sm">
        <thead><tr className="bg-surface-container-lowest"><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Details</th></tr></thead>
        <tbody>{audit.map((a) => (
          <tr key={a.audit_id} className="hover:bg-surface-container/50">
            <td className="td text-label-sm text-outline whitespace-nowrap">{dateTime(a.created_at)}</td>
            <td className="td">{a.user_name}</td>
            <td className="td"><span className={a.action.includes("fail") || a.action.includes("erase") ? "chip-crimson" : "chip-neutral"}>{prettyAction(a.action)}</span></td>
            <td className="td text-label-sm text-on-surface-variant truncate max-w-md">{prettyDetails(a.details)}</td></tr>))}</tbody></table></div>
    </div>
  );
}
