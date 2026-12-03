import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errMsg } from "../../api/client";
import { useAuth } from "../../lib/auth";
import { Button, Field, FormAlert, Input, Select } from "../../ui";
import { AuthFrame, AuthHeading, PasswordInput } from "./AuthFrame";

const SIZES = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"];
const STEPS = ["A platform administrator approves the company.", "You post jobs, each with a weighted rubric.",
  "Candidates apply; LIRES scores every CV against the rubric and the rest of the pool.",
  "You shortlist and schedule interviews; invitations go out automatically."];

export default function RegisterCompanyPage() {
  const { user, home, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ company_name: "", industry: "", website: "", location: "", size: "11-50",
    description: "", name: "", title: "", email: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user) return <Navigate to={home} replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.password !== f.confirm) { setError("The passwords don't match"); return; }
    setBusy(true); setError("");
    const { confirm: _c, ...body } = f;
    try { const r = await register("company", body); nav(r.home, { replace: true }); }
    catch (err) { setError(errMsg(err, "Registration failed")); } finally { setBusy(false); }
  }

  return (
    <AuthFrame side={<>
      <h1 className="text-2xl font-semibold text-white">Hire from evidence, not keywords.</h1>
      <ol className="mt-6 flex flex-col gap-3">
        {STEPS.map((s, i) => (
          <li key={s} className="grid grid-cols-[28px_1fr] items-baseline gap-3 text-md text-sidebar-ink/85">
            <span className="num flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-sm font-semibold">{i + 1}</span>{s}
          </li>
        ))}
      </ol>
    </>}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <AuthHeading title="Register your company" summary="You'll be the company's first HR manager and can add colleagues later." />
        <Field label="Company name">{(id) => <Input id={id} required minLength={2} value={f.company_name} onChange={set("company_name")} autoComplete="organization" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry">{(id) => <Input id={id} value={f.industry} onChange={set("industry")} />}</Field>
          <Field label="Company size">{(id) => <Select id={id} value={f.size} onChange={set("size")}>{SIZES.map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
          <Field label="Website">{(id) => <Input id={id} type="url" value={f.website} onChange={set("website")} placeholder="https://" />}</Field>
          <Field label="Location">{(id) => <Input id={id} value={f.location} onChange={set("location")} />}</Field>
        </div>
        <div className="mt-1 border-t border-line pt-4 text-sm font-medium text-ink-2">Your account</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name">{(id) => <Input id={id} required minLength={2} value={f.name} onChange={set("name")} autoComplete="name" />}</Field>
          <Field label="Your job title">{(id) => <Input id={id} value={f.title} onChange={set("title")} />}</Field>
        </div>
        <Field label="Work email">{(id) => <Input id={id} type="email" required value={f.email} onChange={set("email")} autoComplete="email" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" hint="8 or more characters">{(id, d) => <PasswordInput id={id} describedBy={d} value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" />}</Field>
          <Field label="Confirm password">{(id) => <PasswordInput id={id} value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" />}</Field>
        </div>
        {error && <FormAlert message={error} />}
        <Button type="submit" variant="primary" busy={busy} className="h-10">Register company</Button>
        <p className="text-sm text-ink-2">Already registered? <Link to="/login" className="text-accent hover:underline">Sign in</Link> ·
          Looking for a job? <Link to="/register" className="text-accent hover:underline">Candidate sign-up</Link></p>
      </form>
    </AuthFrame>
  );
}
