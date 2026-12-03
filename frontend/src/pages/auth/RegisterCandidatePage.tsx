import { FormEvent, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errMsg } from "../../api/client";
import { useAuth } from "../../lib/auth";
import { cls } from "../../lib/format";
import { Button, Field, FormAlert, Icon, Input } from "../../ui";
import { AuthFrame, AuthHeading, PasswordInput } from "./AuthFrame";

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
  const [fileError, setFileError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  if (user) return <Navigate to={home} replace />;

  function pick(fl: File | undefined | null) {
    if (!fl) return;
    if (!/\.(pdf|docx)$/i.test(fl.name)) { setFileError("Your CV must be a PDF or Word (.docx) file"); return; }
    if (fl.size > MAX_MB * 1024 * 1024) { setFileError(`Your CV must be smaller than ${MAX_MB} MB`); return; }
    setFileError(""); setFile(fl);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!file) { setFileError("Please attach your CV"); return; }
    if (f.password !== f.confirm) { setError("The passwords don't match"); return; }
    if (!consent) { setError("Please accept the data processing consent"); return; }
    const fd = new FormData();
    Object.entries({ name: f.name, email: f.email, phone: f.phone, password: f.password }).forEach(([k, v]) => fd.append(k, v));
    fd.append("consent", "true");
    fd.append("file", file);
    setBusy(true);
    try { const r = await register("candidate", fd); nav(r.home, { replace: true }); }
    catch (err) { setError(errMsg(err, "Registration failed")); } finally { setBusy(false); }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <AuthHeading title="Create your candidate profile" summary="Upload your CV once and apply to any job on LIRES." />
        <Field label="Full name">{(id) => <Input id={id} required minLength={2} value={f.name} onChange={set("name")} autoComplete="name" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email">{(id) => <Input id={id} type="email" required value={f.email} onChange={set("email")} autoComplete="email" />}</Field>
          <Field label="Phone (optional)">{(id) => <Input id={id} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" />}</Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" hint="8 or more characters">{(id, d) => <PasswordInput id={id} describedBy={d} value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" />}</Field>
          <Field label="Confirm password">{(id) => <PasswordInput id={id} value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" />}</Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <span id="cv-label" className="text-sm font-medium">Your CV</span>
          <button type="button" aria-labelledby="cv-label" aria-describedby="cv-help" onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            className={cls("flex items-center gap-3 rounded-panel border border-dashed px-4 py-3 text-left transition-colors",
              drag ? "border-accent bg-accent-soft" : fileError ? "border-critical" : "border-line-strong hover:border-accent")}>
            <Icon n={file ? "description" : "upload_file"} className={cls("text-[24px]", file ? "text-accent" : "text-ink-3")} />
            <span className="min-w-0 text-base">{file ? <><b className="break-all">{file.name}</b> · {(file.size / 1024).toFixed(0)} KB · choose another</> : "Drop your CV here or choose a file"}</span>
          </button>
          <p id="cv-help" className={cls("text-sm", fileError ? "text-critical" : "text-ink-3")}>{fileError || `PDF or Word (.docx), up to ${MAX_MB} MB`}</p>
          <input ref={input} type="file" accept=".pdf,.docx" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>
        <label className="flex items-start gap-2.5 text-sm text-ink-2">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I consent to LIRES storing my CV and profile under Bahrain's PDPL. My CV is analysed by AI <b>only when I apply
            to a job</b>, and only the companies I apply to see my application. I can delete my account and all my data at any time.</span>
        </label>
        {error && <FormAlert message={error} />}
        <Button type="submit" variant="primary" busy={busy} className="h-10">Create account</Button>
        <p className="text-sm text-ink-2">Already registered? <Link to="/login" className="text-accent hover:underline">Sign in</Link> ·
          Hiring? <Link to="/register/company" className="text-accent hover:underline">Register your company</Link></p>
      </form>
    </AuthFrame>
  );
}
