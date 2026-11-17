import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errMsg } from "../api/client";
import type { Role } from "../api/types";
import { ErrorBox, Icon, Spinner } from "../components/ui";
import { useAuth } from "../lib/auth";
import { cls } from "../lib/format";

const ROLES: { v: Role; label: string; icon: string; hint: string }[] = [
  { v: "manager", label: "HR Manager", icon: "manage_accounts", hint: "Jobs, rubrics, comparisons, reports & analytics" },
  { v: "recruiter", label: "HR Recruiter", icon: "badge", hint: "Upload resumes, review scores & export reports" },
  { v: "admin", label: "System Admin", icon: "admin_panel_settings", hint: "Users, roles, settings & audit" },
];
const DEMO: Record<Role, string> = { manager: "manager@lires.bh", recruiter: "recruiter@lires.bh", admin: "admin@lires.bh" };

export default function LoginPage() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [role, setRole] = useState<Role>("manager");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (user) return <Navigate to={user.role === "recruiter" ? "/leaderboard" : "/analytics"} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const u = await login(email, password, role);
      nav(u.role === "recruiter" ? "/leaderboard" : "/analytics");
    } catch (err) { setError(errMsg(err, "Sign-in failed")); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Brand panel */}
      <section className="relative hidden lg:flex flex-col justify-between p-space-xl bg-surface-container-lowest overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-primary-container/20 blur-3xl" />
        <div className="absolute -bottom-40 right-0 w-[420px] h-[420px] rounded-full bg-secondary/10 blur-3xl" />
        <div className="relative flex items-center gap-space-sm">
          <img src="/favicon.svg" className="h-10 w-10" alt="" />
          <div>
            <div className="text-headline-md font-bold tracking-tight uppercase">LIRES</div>
            <div className="font-mono text-label-sm text-primary uppercase tracking-wider">LLM-Based Intelligent Recruitment Evaluation System</div>
          </div>
        </div>
        <div className="relative max-w-lg">
          <h1 className="text-headline-xl text-on-surface">Audit-grade candidate intelligence for strategic HR teams.</h1>
          <p className="mt-space-md text-body-lg text-on-surface-variant">
            Semantic resume parsing, quantified 0–100 suitability scoring, multi-level benchmarking and the
            Cost-to-Ability Ratio — in one advisory workspace.
          </p>
          <div className="mt-space-lg grid grid-cols-3 gap-space-sm">
            {[["0–100", "Weighted suitability"], ["3-tier", "Local · Org · Market"], ["BHD/pt", "Cost-to-Ability"]].map(([a, b]) => (
              <div key={a} className="card-tight">
                <div className="font-mono text-headline-sm text-secondary">{a}</div>
                <div className="font-mono text-label-sm text-on-surface-variant mt-1">{b}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative font-mono text-label-sm text-outline">
          Applied Science University · CSC 425 Graduation Project · Supervisor: Prof. Hilal Al-Bayatti
        </div>
      </section>

      {/* Login card */}
      <section className="flex items-center justify-center p-space-lg">
        <form onSubmit={submit} className="w-full max-w-md flex flex-col gap-space-md">
          <div className="lg:hidden flex items-center gap-space-sm mb-space-md">
            <img src="/favicon.svg" className="h-9 w-9" alt="" /><span className="text-headline-md font-bold">LIRES</span>
          </div>
          <div>
            <span className="label">Enterprise Access Portal</span>
            <h2 className="text-headline-lg mt-1">Sign in to your workspace</h2>
            <p className="text-body-sm text-on-surface-variant mt-1">Role-based access is enforced by the server for every request.</p>
          </div>

          <div className="grid grid-cols-3 gap-space-xs p-1 rounded-xl bg-surface-container-lowest">
            {ROLES.map((r) => (
              <button type="button" key={r.v} onClick={() => setRole(r.v)}
                className={cls("flex flex-col items-center gap-1 py-space-sm rounded-lg transition-colors",
                  role === r.v ? "bg-primary-container text-white shadow-md" : "text-on-surface-variant hover:bg-surface-container")}>
                <Icon n={r.icon} className="text-xl" />
                <span className="font-mono text-label-md">{r.label}</span>
              </button>
            ))}
          </div>
          <p className="font-mono text-label-sm text-outline -mt-space-sm">{ROLES.find((r) => r.v === role)?.hint}</p>

          <label className="flex flex-col gap-1">
            <span className="label">Work email</span>
            <input className="input" type="email" autoComplete="username" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="name@company.bh" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="label">Password</span>
            <div className="relative">
              <input className="input pr-10" type={show ? "text" : "password"} autoComplete="current-password" required
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface">
                <Icon n={show ? "visibility_off" : "visibility"} className="text-lg" />
              </button>
            </div>
          </label>
          {error && <ErrorBox msg={error} />}
          <button className="btn-primary h-11" disabled={busy}>
            {busy ? <Spinner className="text-white" /> : <Icon n="login" />} Sign in as {ROLES.find((r) => r.v === role)?.label}
          </button>

          <div className="card-tight flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="label">Demo account</span>
              <button type="button" className="btn-ghost" onClick={() => { setEmail(DEMO[role]); setPassword("Lires@2026"); }}>
                <Icon n="bolt" className="text-sm" /> Autofill
              </button>
            </div>
            <span className="font-mono text-label-md text-on-surface">{DEMO[role]} · Lires@2026</span>
          </div>

          <div className="flex items-center justify-between font-mono text-label-sm text-on-surface-variant">
            <Link className="hover:text-primary flex items-center gap-1" to="/careers"><Icon n="work" className="text-sm" />Applicant portal</Link>
            <Link className="hover:text-primary flex items-center gap-1" to="/careers/status"><Icon n="track_changes" className="text-sm" />Track an application</Link>
          </div>
        </form>
      </section>
    </div>
  );
}
