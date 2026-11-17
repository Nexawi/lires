import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import { PageHeader } from "../components/Shell";
import { ErrorBox, Icon, Loading, SectionTitle, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { cls, dateTime, fmt } from "../lib/format";

export default function SettingsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [s, setS] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [test, setTest] = useState<any>(null);
  const [bench, setBench] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = () => api.get("/settings").then((r) => {
    setS(r.data);
    setForm({ OLLAMA_MODEL: r.data.llm.model, OLLAMA_URL: r.data.llm.url, LLM_TEMPERATURE: r.data.llm.temperature, LLM_FALLBACK: r.data.llm.fallback_enabled });
  }).catch((e) => setError(errMsg(e)));
  useEffect(() => {
    load();
    api.get("/benchmarks").then((r) => setBench(r.data.items));
    if (can("admin", "manager")) api.get("/audit?limit=60").then((r) => setAudit(r.data.items));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(kind: string, fn: () => Promise<any>) {
    setBusy(kind);
    try { await fn(); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  if (error) return <div className="p-gutter"><ErrorBox msg={error} /></div>;
  if (!s) return <Loading />;
  const llm = s.llm, db = s.database;
  const ok = llm.reachable && llm.model_available;

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">System configuration · Report §5.1 implementation layers</span>}
        title="Settings & Supabase Sync"
        chips={<><span className={cls("pill", ok ? "bg-secondary-container/20 text-secondary" : "bg-tertiary-container/30 text-tertiary")}>{ok ? "LLM online" : "LLM fallback mode"}</span>
          <span className={cls("pill", db.is_supabase ? "bg-secondary-container/20 text-secondary" : "bg-surface-container-highest text-on-surface")}>{db.is_supabase ? "Supabase connected" : db.dialect}</span></>}
        actions={!s.can_edit && <span className="font-mono text-label-sm text-on-surface-variant">Read-only — only System Admins can change settings</span>} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-space-lg items-start">
        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="neurology" title="LLM Engine — Ollama (Llama 3)" sub="Resume parsing, semantic evaluation and synopsis drafting."
            right={<span className={cls("chip", ok ? "chip-emerald" : llm.reachable ? "chip-amber" : "chip-crimson")}>{ok ? "model ready" : llm.reachable ? "model not pulled" : "unreachable"}</span>} />
          <div className="grid grid-cols-2 gap-space-sm font-mono text-label-sm">
            <Stat k="Active engine" v={llm.active_engine} tone={ok ? "text-secondary" : "text-tertiary"} />
            <Stat k="Server" v={llm.url} />
            <Stat k="Models installed" v={llm.models?.length ? llm.models.join(", ") : "—"} />
            <Stat k="Timeout" v={`${llm.timeout}s`} />
          </div>
          {!ok && <div className="p-space-sm rounded-lg bg-surface-container font-mono text-label-sm text-on-surface-variant flex flex-col gap-1">
            <span className="text-tertiary">To enable the LLM:</span>
            <code>1. Install Ollama → https://ollama.com/download</code>
            <code>2. ollama pull {llm.model}</code>
            <code>3. Keep `ollama serve` running (port 11434), then press Test.</code>
            <span>Until then LIRES uses its deterministic evaluator so the pipeline never stops.</span></div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            <label className="flex flex-col gap-1"><span className="label">Model</span><input className="input font-mono" disabled={!s.can_edit} value={form.OLLAMA_MODEL} onChange={(e) => setForm({ ...form, OLLAMA_MODEL: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="label">Ollama URL</span><input className="input font-mono" disabled={!s.can_edit} value={form.OLLAMA_URL} onChange={(e) => setForm({ ...form, OLLAMA_URL: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="label">Temperature: {form.LLM_TEMPERATURE}</span>
              <input type="range" min={0} max={1} step={0.05} disabled={!s.can_edit} value={form.LLM_TEMPERATURE} onChange={(e) => setForm({ ...form, LLM_TEMPERATURE: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-space-sm mt-5"><input type="checkbox" className="w-4 h-4 accent-primary-container" disabled={!s.can_edit} checked={!!form.LLM_FALLBACK} onChange={(e) => setForm({ ...form, LLM_FALLBACK: e.target.checked })} />
              <span className="text-body-sm">Fall back to deterministic engine when Ollama is down</span></label>
          </div>
          <div className="flex gap-space-sm justify-end">
            {can("admin", "manager") && <button className="btn-secondary" disabled={!!busy} onClick={() => run("test", async () => { const r = await api.post("/settings/test-llm"); setTest(r.data); load(); })}>
              {busy === "test" ? <Spinner /> : <Icon n="science" />}Test connection</button>}
            {s.can_edit && <button className="btn-primary" disabled={!!busy} onClick={() => run("save", async () => { const r = await api.put("/settings", form); setS(r.data); toast("Engine settings saved"); })}>
              {busy === "save" ? <Spinner className="text-white" /> : <Icon n="save" />}Save</button>}
          </div>
          {test && <div className="bg-surface-container-lowest rounded-lg p-space-sm font-mono text-label-sm">
            <div className="flex justify-between"><span className={test.engine.startsWith("Ollama") ? "text-secondary" : "text-tertiary"}>{test.engine}</span><span>{test.latency_ms} ms</span></div>
            <pre className="whitespace-pre-wrap text-on-surface-variant mt-1">{JSON.stringify(test.sample_output, null, 1)}</pre></div>}
        </div>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="database" tone="text-secondary" title="Database — Supabase PostgreSQL" sub="Set DATABASE_URL to your Supabase connection string; SQLite is used when it is empty."
            right={<span className={db.is_supabase ? "chip-emerald" : "chip-neutral"}>{db.dialect}</span>} />
          <div className="grid grid-cols-2 gap-space-sm font-mono text-label-sm">
            <Stat k="Host" v={db.host} /><Stat k="Database" v={db.database} />
            <Stat k="Last evaluation sync" v={dateTime(db.last_evaluation)} /><Stat k="RLS policies" v={db.rls_script} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-space-sm">
            {Object.entries(db.row_counts).map(([t, n]) => (
              <div key={t} className="bg-surface-container-lowest rounded-lg p-space-sm"><div className="font-mono text-label-sm text-outline truncate">{t}</div>
                <div className="font-mono text-label-lg text-on-surface">{fmt(n as number, 0)}</div></div>
            ))}
          </div>
          <div className="p-space-sm rounded-lg bg-surface-container font-mono text-label-sm text-on-surface-variant flex flex-col gap-1">
            <span className="text-primary">Connect Supabase</span>
            <code>Project Settings → Database → Connection string (URI)</code>
            <code>DATABASE_URL=postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres</code>
            <code>Run supabase/schema.sql in the SQL editor to enable Row Level Security.</code>
          </div>
          <div className="grid grid-cols-2 gap-space-sm font-mono text-label-sm">
            <Stat k="Resume storage" v={s.storage.supabase_bucket ? `Supabase bucket “${s.storage.supabase_bucket}” + local` : "Local disk"} />
            <Stat k="Upload limits" v={`${s.limits.max_batch_files} files · ${s.limits.max_file_mb} MB · ${s.limits.formats.join("/")}`} />
            <Stat k="Pipeline workers" v={s.limits.async ? `${s.limits.workers} background workers` : "inline"} />
            <Stat k="Security" v="JWT · RBAC · audit log · PII redaction" />
          </div>
        </div>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="finance" tone="text-tertiary" title="Market Benchmark Feed" sub={`${s.market_api.provider} · cache ${s.market_api.cache_days} days · rate-limited`}
            right={can("admin", "manager") && <button className="btn-secondary h-8 text-body-sm" disabled={!!busy}
              onClick={() => run("bench", async () => { const r = await api.post("/benchmarks/refresh"); toast(`Refreshed ${r.data.refreshed} role benchmarks`); const b = await api.get("/benchmarks"); setBench(b.data.items); })}>
              {busy === "bench" ? <Spinner /> : <Icon n="refresh" className="text-sm" />}Refresh</button>} />
          {!s.market_api.configured && <p className="font-mono text-label-sm text-on-surface-variant">Set RAPIDAPI_KEY (JSearch “estimated-salary”) for live salary data; otherwise the bundled GCC reference dataset is used.</p>}
          <div className="max-h-72 overflow-y-auto"><table className="w-full text-body-sm">
            <thead><tr className="bg-surface-container-lowest"><th className="th">Role / skill</th><th className="th">Market score</th><th className="th">P25 · P50 · P75 (BHD)</th><th className="th">Fetched</th></tr></thead>
            <tbody>{bench.filter((b) => !b.skill_name).concat(bench.filter((b) => b.skill_name).slice(0, 30)).map((b) => (
              <tr key={b.benchmark_id} className="hover:bg-surface-container/50">
                <td className="td">{b.skill_name ? <span className="text-on-surface-variant">↳ {b.skill_name}</span> : <span className="font-semibold">{b.job_title}</span>}</td>
                <td className="td font-mono text-label-md">{fmt(b.market_avg_score)}{b.prevalence != null && <span className="text-outline"> · {fmt(b.prevalence * 100, 0)}%</span>}</td>
                <td className="td font-mono text-label-md">{b.avg_salary ? `${fmt(b.p25_salary, 0)} · ${fmt(b.avg_salary, 0)} · ${fmt(b.p75_salary, 0)}` : "—"}</td>
                <td className="td font-mono text-label-sm text-outline">{dateTime(b.fetched_at)}</td></tr>))}</tbody></table></div>
        </div>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="key" title="Change Password" sub="Minimum 8 characters." />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            <input className="input" type="password" placeholder="Current password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
            <input className="input" type="password" placeholder="New password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
          </div>
          <button className="btn-secondary self-end" disabled={!!busy || pw.new_password.length < 8}
            onClick={() => run("pw", async () => { await api.post("/auth/change-password", pw); setPw({ current_password: "", new_password: "" }); toast("Password updated"); })}>
            {busy === "pw" ? <Spinner /> : <Icon n="lock_reset" />}Update password</button>
        </div>
      </div>

      {audit.length > 0 && (
        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="shield" tone="text-tertiary" title="Audit Trail (NFR-08)" sub="Latest 60 events — timestamped with user attribution; append-only." />
          <div className="max-h-96 overflow-y-auto"><table className="w-full text-body-sm">
            <thead><tr className="bg-surface-container-lowest"><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Entity</th><th className="th">Details</th></tr></thead>
            <tbody>{audit.map((a) => (
              <tr key={a.audit_id} className="hover:bg-surface-container/50">
                <td className="td font-mono text-label-sm text-outline whitespace-nowrap">{dateTime(a.created_at)}</td>
                <td className="td">{a.user_name}</td><td className="td"><span className={a.action.includes("fail") || a.action.includes("erase") ? "chip-crimson" : "chip-neutral"}>{a.action}</span></td>
                <td className="td font-mono text-label-sm">{a.entity ? `${a.entity} #${a.entity_id ?? "—"}` : "—"}</td>
                <td className="td font-mono text-label-sm text-on-surface-variant truncate max-w-md">{JSON.stringify(a.details)}</td></tr>))}</tbody></table></div>
        </div>
      )}
    </div>
  );
}

const Stat = ({ k, v, tone = "text-on-surface" }: { k: string; v: any; tone?: string }) =>
  <div className="bg-surface-container-lowest rounded-lg p-space-sm min-w-0"><div className="text-outline uppercase">{k}</div><div className={cls("truncate", tone)} title={String(v)}>{v ?? "—"}</div></div>;
