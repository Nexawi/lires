import { FormEvent, useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Company } from "../api/types";
import { useAuth } from "../lib/auth";
import { Button, Field, FormAlert, Input, PageHeader, PageSkeleton, Section, StatusBadge, Textarea, useToast } from "../ui";

const FIELDS: [keyof Company, string, string?][] = [
  ["name", "Company name"], ["industry", "Industry"], ["location", "Location"], ["size", "Company size", "e.g. 50–200"],
  ["website", "Website", "https://"], ["logo_url", "Logo address", "https://"],
];
const STATUS = { pending: ["hold", "Waiting for approval"], approved: ["hired", "Approved"], suspended: ["rejected", "Suspended"] } as const;

export default function CompanyProfilePage() {
  const { can, refresh } = useAuth();
  const toast = useToast();
  const q = useApi<{ company: Company }>(keys.company(), "/company");
  const [form, setForm] = useState<Partial<Company>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const manager = can("manager");
  const c = q.data?.company;
  useEffect(() => { if (c) setForm(c); }, [c]);
  if (!c) return <><PageHeader title="Company profile" /><PageSkeleton variant="form" /></>;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const body = Object.fromEntries([...FIELDS.map(([k]) => k), "description"].map((k) => [k, (form as Record<string, unknown>)[k] ?? ""]));
    try {
      const r = await api.put("/company", body);
      queryClient.setQueryData(keys.company(), { company: r.data.company });
      toast("Company profile saved"); refresh().catch(() => {});
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }
  const [tone, label] = STATUS[c.status];

  return (
    <form onSubmit={save} className="max-w-[860px]">
      <PageHeader title="Company profile" summary={<span className="flex items-center gap-2"><StatusBadge status={tone} label={label} />Shown to candidates with your jobs.</span>}
        actions={manager && <Button type="submit" variant="primary" busy={busy}>Save</Button>} />
      <div className="flex flex-col gap-10">
        <Section title="Details">
          <div className="grid gap-4 rounded-panel border border-line bg-surface p-5 sm:grid-cols-2">
            {FIELDS.map(([k, l, ph]) => (
              <Field key={k} label={l}>{(id) => <Input id={id} disabled={!manager} placeholder={ph} value={String(form[k] ?? "")} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />}</Field>
            ))}
          </div>
        </Section>
        <Section title="About the company">
          <div className="rounded-panel border border-line bg-surface p-5">
            <Field label="Description" hint="A few sentences candidates read before applying">{(id, d) =>
              <Textarea id={id} aria-describedby={d} rows={6} disabled={!manager} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field>
          </div>
        </Section>
        {error && <FormAlert message={error} />}
        {!manager && <p className="text-sm text-ink-3">Only HR managers can edit the company profile.</p>}
      </div>
    </form>
  );
}
