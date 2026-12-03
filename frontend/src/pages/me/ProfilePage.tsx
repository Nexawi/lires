import { FormEvent, useEffect, useRef, useState } from "react";
import { api, download, errMsg, runBeforeSignOut, tokenStore } from "../../api/client";
import { keys } from "../../api/keys";
import { queryClient, useApi } from "../../api/query";
import type { CandidateProfile } from "../../api/types";
import { useCvViewer } from "../../cv/CvViewer";
import { useAuth } from "../../lib/auth";
import { date, EDU_LABEL, fmt } from "../../lib/format";
import { Button, Dialog, Field, FormAlert, Input, PageHeader, PageSkeleton, Section, useToast } from "../../ui";

type Analytics = { top_gaps: { skill: string; count: number }[]; skills_vs_market: { skill: string; you: number | null; market: number | null }[] };

function SkillRow({ name, you, market }: { name: string; you: number | null; market: number | null }) {
  const v = Math.max(0, Math.min(100, you ?? 0));
  return (
    <li className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_72px] items-center gap-4 py-2">
      <span className="truncate text-base" title={name}>{name}</span>
      <span className="relative block h-[14px]" role="img" aria-label={`${name}: you ${fmt(you, 0)}, market average ${fmt(market, 0)}`}>
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-track" />
        <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent" style={{ width: `${v}%` }} />
        {market !== null && <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-median" style={{ left: `${market}%` }} />}
      </span>
      <span className="num text-right text-sm text-ink-2">{fmt(you, 0)} <span className="text-ink-3">/ {fmt(market, 0)}</span></span>
    </li>
  );
}

export default function ProfilePage() {
  const toast = useToast();
  const { refresh } = useAuth();
  const cv = useCvViewer();
  const q = useApi<{ profile: CandidateProfile }>(keys.me.profile(), "/me/profile");
  const an = useApi<Analytics>(keys.me.analytics(), "/me/analytics");
  const [form, setForm] = useState({ name: "", phone: "", location: "", expected_salary: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [del, setDel] = useState(false);
  const [pw, setPw] = useState("");
  const [delErr, setDelErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const p = q.data?.profile;

  useEffect(() => {
    if (p) setForm({ name: p.name || "", phone: p.phone || "", location: p.location || "", expected_salary: p.expected_salary ? String(p.expected_salary) : "" });
  }, [p]);
  if (!p) return <><PageHeader title="Profile & CV" /><PageSkeleton variant="form" /></>;

  const put = (profile: CandidateProfile) => queryClient.setQueryData(keys.me.profile(), { profile });
  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    try {
      const r = await api.put("/me/profile", { ...form, expected_salary: form.expected_salary ? Number(form.expected_salary) : null });
      put(r.data.profile); toast("Profile saved"); refresh().catch(() => {});
    } catch (err) { setError(errMsg(err)); } finally { setSaving(false); }
  }
  async function toggleEmail(v: boolean) { put((await api.put("/me/profile", { notify_email: v })).data.profile); }
  async function upload(f?: File) {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    setUploading(true);
    try { put((await api.post("/me/cv", fd)).data.profile); toast("CV updated"); }
    catch (err) { toast(errMsg(err), "err"); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }
  async function erase() {
    setDelErr("");
    try { await api.delete("/me", { data: { password: pw } }); tokenStore.clear(); runBeforeSignOut(); location.assign("/login"); }
    catch (err) { setDelErr(errMsg(err)); }
  }
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Profile & CV" summary={`${p.email} · ${p.email_verified ? "verified" : "not verified yet"} · profile ${p.completeness}% complete`} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-10">
          <Section title="Your details">
            <form onSubmit={save} className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name">{(id) => <Input id={id} required minLength={2} value={form.name} onChange={set("name")} />}</Field>
                <Field label="Phone">{(id) => <Input id={id} value={form.phone} onChange={set("phone")} />}</Field>
                <Field label="Location">{(id) => <Input id={id} value={form.location} onChange={set("location")} placeholder="City, country" />}</Field>
                <Field label="Expected monthly salary (BHD)" hint="Used for applications you make from now on">{(id, d) =>
                  <Input id={id} aria-describedby={d} type="number" min={150} max={20000} value={form.expected_salary} onChange={set("expected_salary")} />}</Field>
              </div>
              {error && <FormAlert message={error} />}
              <Button type="submit" variant="primary" busy={saving} className="self-start">Save</Button>
            </form>
          </Section>
          <Section title="What the AI read from your CV" aside="To change it, upload an updated CV">
            {!p.parsed ? <p className="text-base text-ink-2">{p.cv.version > 0 ? "Your CV is read by the AI when you apply to your next job." : "Upload your CV to get started."}</p> : (
              <div className="rounded-panel border border-line bg-surface">
                {!p.cv.parsed && <p className="border-b border-line bg-flag-low-soft px-5 py-2 text-sm text-flag-low">Shown from your previous CV. Your new CV is read on your next application.</p>}
                <dl className="grid gap-x-6 gap-y-2 px-5 py-4 text-base sm:grid-cols-[140px_1fr]">
                  <dt className="text-ink-3">Current title</dt><dd>{p.parsed.current_title || "—"}</dd>
                  <dt className="text-ink-3">Experience</dt><dd className="num">{fmt(p.parsed.years_experience)} years</dd>
                  <dt className="text-ink-3">Education</dt><dd>{p.parsed.education || EDU_LABEL[p.parsed.highest_education_level || ""] || "—"}</dd>
                </dl>
                {an.data?.skills_vs_market.length ? (
                  <div className="border-t border-line px-5 py-3">
                    <div className="flex items-baseline justify-between text-sm text-ink-2"><span>Your skills against the market</span><span>you / market average</span></div>
                    <ul className="mt-1">{an.data.skills_vs_market.map((s) => <SkillRow key={s.skill} name={s.skill} you={s.you} market={s.market} />)}</ul>
                  </div>
                ) : null}
                {an.data?.top_gaps.length ? (
                  <p className="border-t border-line px-5 py-3 text-sm text-ink-2">Most frequent gaps across your applications: {an.data.top_gaps.map((g) => `${g.skill} (${g.count})`).join(", ")}</p>
                ) : null}
              </div>
            )}
          </Section>
        </div>
        <div className="flex flex-col gap-10">
          <Section title="Your CV">
            <div className="rounded-panel border border-line bg-surface p-5">
              <p className="break-all text-base font-medium">{p.cv.filename || "No CV uploaded"}</p>
              {p.cv.uploaded_at && <p className="num text-sm text-ink-3">Uploaded {date(p.cv.uploaded_at)}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {p.cv.version > 0 && <Button variant="primary" icon="visibility" onClick={() => cv.open({ kind: "me" }, p.cv.filename || "CV")}>View CV</Button>}
                <Button icon="upload" busy={uploading} onClick={() => fileRef.current?.click()}>{p.cv.version ? "Replace CV" : "Upload CV"}</Button>
                {p.cv.version > 0 && <Button variant="ghost" icon="download" onClick={() => download("/me/cv", p.cv.filename || "cv")}>Download</Button>}
              </div>
              <input ref={fileRef} type="file" accept=".pdf,.docx" hidden onChange={(e) => upload(e.target.files?.[0])} />
              <p className="mt-4 text-sm text-ink-3">Uploading a CV never runs the AI. Results already given stay as they are; companies may re-score them with your latest CV.</p>
            </div>
          </Section>
          <Section title="Email notifications">
            <label className="flex items-start gap-2.5 rounded-panel border border-line bg-surface p-5 text-base">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]" checked={p.notify_email} onChange={(e) => toggleEmail(e.target.checked)} />
              <span>Email me when my applications or interviews change<span className="block text-sm text-ink-3">In-app notifications are always on.</span></span>
            </label>
          </Section>
          <Section title="Delete my account">
            <div className="rounded-panel border border-critical/30 bg-surface p-5">
              <p className="text-base text-ink-2">Permanently deletes your account, CV, profile, every application (including finalized evaluations), interviews and notifications.</p>
              <Button variant="danger" className="mt-4" onClick={() => setDel(true)}>Delete my account…</Button>
            </div>
          </Section>
        </div>
      </div>
      <Dialog open={del} onClose={() => setDel(false)} title="Delete your account?"
        footer={<><Button onClick={() => setDel(false)}>Keep my account</Button><Button variant="danger" onClick={erase} disabled={!pw}>Delete everything</Button></>}>
        <p className="mb-3">This can't be undone. Companies you applied to will no longer see your applications. Enter your password to confirm.</p>
        <Field label="Password">{(id) => <Input id={id} type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />}</Field>
        {delErr && <div className="mt-3"><FormAlert message={delErr} /></div>}
      </Dialog>
    </>
  );
}
