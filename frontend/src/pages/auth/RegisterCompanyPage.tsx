import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errMsg } from "../../api/client";
import { ErrorBox, Icon, Spinner } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { AuthFrame, PasswordInput } from "./AuthFrame";

const SIZES = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"];

export default function RegisterCompanyPage() {
  const { user, home, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ company_name: "", industry: "", website: "", location: "", size: "11-50",
    description: "", name: "", title: "", email: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user) return <Navigate to={home} replace />;

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.password !== f.confirm) { setError("Passwords don't match"); return; }
    setBusy(true); setError("");
    const { confirm: _c, ...body } = f;
    try { const r = await register("company", body); nav(r.home, { replace: true }); }
    catch (err) { setError(errMsg(err, "Registration failed")); } finally { setBusy(false); }
  }

  return (
    <AuthFrame side={
      <>
        <h1 className="text-headline-xl">Hire with evidence, not keywords.</h1>
        <ol className="mt-space-md flex flex-col gap-space-sm text-body-md text-on-surface-variant list-decimal pl-5">
          <li>Register your company — a platform administrator approves it.</li>
          <li>Post jobs with weighted evaluation rubrics.</li>
          <li>Candidates apply; LIRES scores and ranks every CV against your rubric.</li>
          <li>Schedule interviews — invitations and calendar files go out automatically.</li>
        </ol>
      </>
    }>
      <form onSubmit={submit} className="flex flex-col gap-space-sm">
        <div>
          <span className="label">Company account</span>
          <h2 className="text-headline-lg mt-1">Register your company</h2>
          <p className="text-body-sm text-on-surface-variant mt-1">You'll be the company's first HR Manager and can add colleagues later.</p>
        </div>
        <label className="flex flex-col gap-1"><span className="label">Company name</span>
          <input className="input" required minLength={2} value={f.company_name} onChange={set("company_name")} autoComplete="organization" /></label>
        <div className="grid sm:grid-cols-2 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Industry</span>
            <input className="input" value={f.industry} onChange={set("industry")} placeholder="e.g. Banking" /></label>
          <label className="flex flex-col gap-1"><span className="label">Company size</span>
            <select className="input" value={f.size} onChange={set("size")}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="label">Website</span>
            <input className="input" type="url" value={f.website} onChange={set("website")} placeholder="https://" /></label>
          <label className="flex flex-col gap-1"><span className="label">Location</span>
            <input className="input" value={f.location} onChange={set("location")} placeholder="Manama, Bahrain" /></label>
        </div>
        <div className="h-px bg-white/5 my-1" />
        <div className="grid sm:grid-cols-2 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Your name</span>
            <input className="input" required minLength={2} value={f.name} onChange={set("name")} autoComplete="name" /></label>
          <label className="flex flex-col gap-1"><span className="label">Your job title</span>
            <input className="input" value={f.title} onChange={set("title")} placeholder="HR Manager" /></label>
        </div>
        <label className="flex flex-col gap-1"><span className="label">Work email</span>
          <input className="input" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></label>
        <div className="grid sm:grid-cols-2 gap-space-sm">
          <label className="flex flex-col gap-1"><span className="label">Password (8+ characters)</span>
            <PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></label>
          <label className="flex flex-col gap-1"><span className="label">Confirm password</span>
            <PasswordInput value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" /></label>
        </div>
        {error && <ErrorBox msg={error} />}
        <button className="btn-primary h-11" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="domain_add" />} Register company</button>
        <p className="font-mono text-label-sm text-on-surface-variant">
          Already registered? <Link to="/login" className="text-primary hover:underline">Sign in</Link> ·
          Looking for a job? <Link to="/register" className="text-primary hover:underline">Candidate sign-up</Link>
        </p>
      </form>
    </AuthFrame>
  );
}
