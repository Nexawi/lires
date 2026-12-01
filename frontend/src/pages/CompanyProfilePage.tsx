import { FormEvent, useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import type { Company } from "../api/types";
import { PageHeader } from "../components/Shell";
import { ErrorBox, Icon, Loading, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";

const FIELDS: [keyof Company, string, string?][] = [
  ["name", "Company name"], ["industry", "Industry"], ["website", "Website", "https://"], ["location", "Location"],
  ["size", "Company size"], ["logo_url", "Logo URL", "https://"],
];
const CHIP = { pending: "chip-amber", approved: "chip-emerald", suspended: "chip-crimson" } as const;

export default function CompanyProfilePage() {
  const { can, refresh } = useAuth();
  const toast = useToast();
  const [c, setC] = useState<Company | null>(null);
  const [form, setForm] = useState<Partial<Company>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const manager = can("manager");

  useEffect(() => { api.get("/company").then((r) => { setC(r.data.company); setForm(r.data.company); }); }, []);
  if (!c) return <Loading />;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const body = Object.fromEntries([...FIELDS.map(([k]) => k), "description"].map((k) => [k, (form as Record<string, unknown>)[k] ?? ""]));
    try { const r = await api.put("/company", body); setC(r.data.company); toast("Company profile saved"); refresh().catch(() => {}); }
    catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg max-w-5xl">
      <PageHeader eyebrow={<span>Shown to candidates on your job postings</span>} title="Company Profile"
        chips={<span className={CHIP[c.status]}>{c.status}</span>} />
      <form onSubmit={save} className="card flex flex-col gap-space-md">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
          {FIELDS.map(([k, label, ph]) => (
            <label key={k} className="flex flex-col gap-1"><span className="label">{label}</span>
              <input className="input" disabled={!manager} placeholder={ph} value={String(form[k] ?? "")} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>
          ))}
        </div>
        <label className="flex flex-col gap-1"><span className="label">About the company</span>
          <textarea className="input h-32 py-space-xs" disabled={!manager} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        {error && <ErrorBox msg={error} />}
        {manager ? <button className="btn-primary self-start" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="save" />}Save</button>
          : <p className="font-mono text-label-sm text-outline">Only HR Managers can edit the company profile.</p>}
      </form>
    </div>
  );
}
