import { FormEvent, useEffect, useRef, useState } from "react";
import { api, download, errMsg, tokenStore } from "../../api/client";
import type { CandidateProfile } from "../../api/types";
import { ErrorBox, Icon, Loading, Modal, SectionTitle, Spinner, useToast } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { date, EDU_LABEL, fmt } from "../../lib/format";

export default function ProfilePage() {
  const toast = useToast();
  const { refresh } = useAuth();
  const [p, setP] = useState<CandidateProfile | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", location: "", expected_salary: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [del, setDel] = useState(false);
  const [pw, setPw] = useState("");
  const [delErr, setDelErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const apply = (x: CandidateProfile) => {
    setP(x);
    setForm({ name: x.name || "", phone: x.phone || "", location: x.location || "", expected_salary: x.expected_salary ? String(x.expected_salary) : "" });
  };
  useEffect(() => { api.get("/me/profile").then((r) => apply(r.data.profile)); }, []);
  if (!p) return <Loading />;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    try {
      const r = await api.put("/me/profile", { ...form, expected_salary: form.expected_salary ? Number(form.expected_salary) : null });
      apply(r.data.profile); toast("Profile saved"); refresh().catch(() => {});
    } catch (err) { setError(errMsg(err)); } finally { setSaving(false); }
  }

  async function toggleEmail(v: boolean) {
    const r = await api.put("/me/profile", { notify_email: v });
    apply(r.data.profile);
  }

  async function upload(f?: File) {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    setUploading(true);
    try { const r = await api.post("/me/cv", fd); apply(r.data.profile); toast("CV updated"); }
    catch (err) { toast(errMsg(err), "err"); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  async function erase() {
    setDelErr("");
    try { await api.delete("/me", { data: { password: pw } }); tokenStore.clear(); location.assign("/login"); }
    catch (err) { setDelErr(errMsg(err)); }
  }

  return (
    <div className="grid lg:grid-cols-3 gap-space-md">
      <div className="lg:col-span-2 flex flex-col gap-space-md">
        <form onSubmit={save} className="card flex flex-col gap-space-md">
          <SectionTitle icon="badge" title="Your details" sub={`${p.email} · ${p.email_verified ? "verified" : "not verified yet"}`} />
          <div className="grid sm:grid-cols-2 gap-space-sm">
            <label className="flex flex-col gap-1"><span className="label">Full name</span>
              <input className="input" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="label">Phone</span>
              <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="label">Location</span>
              <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="City, country" /></label>
            <label className="flex flex-col gap-1"><span className="label">Expected monthly salary (BHD)</span>
              <input className="input" type="number" min={150} max={20000} value={form.expected_salary} onChange={(e) => setForm({ ...form, expected_salary: e.target.value })} /></label>
          </div>
          <p className="font-mono text-label-sm text-outline">Your expected salary applies to applications you make from now on.</p>
          {error && <ErrorBox msg={error} />}
          <button className="btn-primary self-start" disabled={saving}>{saving ? <Spinner className="text-white" /> : <Icon n="save" />}Save</button>
        </form>

        <div className="card flex flex-col gap-space-md">
          <SectionTitle icon="neurology" title="What the AI read from your CV" sub="Read-only — to change it, upload an updated CV." />
          {!p.parsed ? (
            <p className="text-body-sm text-on-surface-variant">
              {p.cv.version > 0 ? "Your current CV will be read by AI when you apply to your next job." : "Upload your CV to get started."}
            </p>
          ) : (
            <div className="flex flex-col gap-space-sm">
              {!p.cv.parsed && <p className="chip-amber self-start">Shown from your previous CV — your new CV is read on your next application</p>}
              <div className="grid sm:grid-cols-3 gap-space-sm">
                <div className="card-tight"><span className="label">Current title</span><div>{p.parsed.current_title || "—"}</div></div>
                <div className="card-tight"><span className="label">Experience</span><div>{fmt(p.parsed.years_experience)} years</div></div>
                <div className="card-tight"><span className="label">Education</span><div>{p.parsed.education || EDU_LABEL[p.parsed.highest_education_level || ""] || "—"}</div></div>
              </div>
              <div className="flex flex-wrap gap-1">
                {p.parsed.skills.map((s) => <span key={s.skill_name} className="chip-indigo">{s.skill_name} · {fmt(s.proficiency_level, 0)}</span>)}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-space-md">
        <div className="card flex flex-col gap-space-sm">
          <SectionTitle icon="description" tone="text-secondary" title="Your CV" />
          <div className="card-tight flex flex-col gap-1">
            <span className="text-body-md font-semibold break-all">{p.cv.filename || "No CV uploaded"}</span>
            <span className="font-mono text-label-sm text-on-surface-variant">Version {p.cv.version} · uploaded {date(p.cv.uploaded_at)}</span>
          </div>
          <div className="flex gap-space-sm flex-wrap">
            <button className="btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? <Spinner className="text-white" /> : <Icon n="upload" />}{p.cv.version ? "Replace CV" : "Upload CV"}</button>
            {p.cv.version > 0 && <button className="btn-outline" onClick={() => download("/me/cv", p.cv.filename || "cv")}><Icon n="download" className="text-base" />Download</button>}
          </div>
          <input ref={fileRef} type="file" accept=".pdf,.docx" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <p className="font-mono text-label-sm text-outline">Uploading a CV never runs the AI. Changing your CV doesn't change applications that were already scored; companies may re-score them using your latest CV.</p>
        </div>

        <div className="card flex flex-col gap-space-sm">
          <SectionTitle icon="notifications" title="Email notifications" />
          <label className="flex items-center gap-space-sm text-body-sm">
            <input type="checkbox" checked={p.notify_email} onChange={(e) => toggleEmail(e.target.checked)} />
            Email me when my applications or interviews change
          </label>
          <p className="font-mono text-label-sm text-outline">In-app notifications are always on.</p>
        </div>

        <div className="card flex flex-col gap-space-sm border border-error/20">
          <SectionTitle icon="delete_forever" tone="text-error" title="Delete my account" />
          <p className="text-body-sm text-on-surface-variant">Permanently deletes your account, CV, profile, every application (including finalized evaluations), interviews and notifications. This can't be undone.</p>
          <button className="btn-outline text-error self-start" onClick={() => setDel(true)}>Delete my account…</button>
        </div>
      </div>

      <Modal open={del} onClose={() => setDel(false)} title="Delete your account?"
        footer={<><button className="btn-secondary" onClick={() => setDel(false)}>Keep my account</button>
          <button className="btn bg-error text-white" onClick={erase} disabled={!pw}>Delete everything</button></>}>
        <p className="text-body-sm mb-space-sm">Enter your password to confirm. Companies you applied to will no longer see your applications.</p>
        <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoComplete="current-password" />
        {delErr && <div className="mt-space-sm"><ErrorBox msg={delErr} /></div>}
      </Modal>
    </div>
  );
}
