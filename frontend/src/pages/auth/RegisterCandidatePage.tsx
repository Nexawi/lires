import { FormEvent, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errMsg } from "../../api/client";
import { ErrorBox, Icon, Spinner } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { cls } from "../../lib/format";
import { AuthFrame, PasswordInput } from "./AuthFrame";

const MAX_MB = 10;

export default function RegisterCandidatePage() {
  const { user, home, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  if (user) return <Navigate to={home} replace />;

  function pick(fl: File | undefined | null) {
    if (!fl) return;
    if (!/\.(pdf|docx)$/i.test(fl.name)) { setError("Your CV must be a PDF or DOCX file"); return; }
    if (fl.size > MAX_MB * 1024 * 1024) { setError(`Your CV must be smaller than ${MAX_MB} MB`); return; }
    setError(""); setFile(fl);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.password !== f.confirm) { setError("Passwords don't match"); return; }
    if (!file) { setError("Please attach your CV"); return; }
    if (!consent) { setError("Please accept the data processing consent"); return; }
    const fd = new FormData();
    Object.entries({ name: f.name, email: f.email, phone: f.phone, password: f.password }).forEach(([k, v]) => fd.append(k, v));
    fd.append("consent", "true");
    fd.append("file", file);
    setBusy(true); setError("");
    try { const r = await register("candidate", fd); nav(r.home, { replace: true }); }
    catch (err) { setError(errMsg(err, "Registration failed")); } finally { setBusy(false); }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-space-sm">
        <div>
          <span className="label">Candidate account</span>
          <h2 className="text-headline-lg mt-1">Create your profile</h2>
          <p className="text-body-sm text-on-surface-variant mt-1">Upload your CV once and apply to any job on LIRES.</p>
        </div>
        <label className="flex flex-col gap-1"><span className="label">Full name</span>
          <input className="input" required minLength={2} value={f.name} onChange={set("name")} autoComplete="name" /></label>
        <div className="grid sm:grid-cols-2 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Email</span>
            <input className="input" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></label>
          <label className="flex flex-col gap-1"><span className="label">Phone (optional)</span>
            <input className="input" type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="+973 …" /></label>
        </div>
        <div className="grid sm:grid-cols-2 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Password (8+ characters)</span>
            <PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></label>
          <label className="flex flex-col gap-1"><span className="label">Confirm password</span>
            <PasswordInput value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" /></label>
        </div>

        <div className="flex flex-col gap-1">
          <span className="label">Your CV (PDF or DOCX, up to {MAX_MB} MB)</span>
          <button type="button" onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={cls("rounded-xl border-2 border-dashed p-space-md flex items-center gap-space-sm text-left transition-colors",
              drag ? "border-primary bg-primary-container/10" : "border-white/10 hover:border-primary/50")}>
            <Icon n={file ? "description" : "upload_file"} className={cls("text-2xl", file ? "text-secondary" : "text-outline")} />
            <span className="text-body-sm">{file ? <><b>{file.name}</b> · {(file.size / 1024).toFixed(0)} KB — click to change</> : "Drop your CV here or click to choose a file"}</span>
          </button>
          <input ref={input} type="file" accept=".pdf,.docx" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>

        <label className="flex items-start gap-space-sm text-body-sm text-on-surface-variant">
          <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I consent to LIRES storing my CV and profile under Bahrain's PDPL. My CV is analysed by AI <b>only when I apply
            to a job</b>, and only the companies I apply to can see my application. I can delete my account and all my data at any time.</span>
        </label>
        {error && <ErrorBox msg={error} />}
        <button className="btn-emerald h-11" disabled={busy}>{busy ? <Spinner /> : <Icon n="person_add" />} Create account</button>
        <p className="font-mono text-label-sm text-on-surface-variant">
          Already registered? <Link to="/login" className="text-primary hover:underline">Sign in</Link> ·
          Hiring? <Link to="/register/company" className="text-primary hover:underline">Register your company</Link>
        </p>
      </form>
    </AuthFrame>
  );
}
