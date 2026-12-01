import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { ErrorBox, Icon, Spinner } from "../components/ui";
import { useAuth } from "../lib/auth";
import { AuthFrame } from "./auth/AuthFrame";

/** Universal sign-in: the role comes from the account, so there is no role picker. */
export default function LoginPage() {
  const { user, home, login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Demo quick sign-in: shown only while the seeded demo accounts exist (and SHOW_DEMO_ACCOUNTS is not false)
  const [demo, setDemo] = useState<{ accounts: { label: string; email: string }[]; password: string | null }>({ accounts: [], password: null });
  useEffect(() => { api.get("/public/demo-accounts").then((r) => setDemo(r.data)).catch(() => {}); }, []);

  if (user) return <Navigate to={next && next.startsWith("/") ? next : home} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await login(email, password);
      const target = next && next.startsWith("/") && !next.startsWith("//") ? next : r.home;
      nav(target, { replace: true });
    } catch (err) { setError(errMsg(err, "Sign-in failed")); } finally { setBusy(false); }
  }

  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-space-md">
        <div>
          <span className="label">Welcome back</span>
          <h2 className="text-headline-lg mt-1">Sign in to LIRES</h2>
          <p className="text-body-sm text-on-surface-variant mt-1">One sign-in for candidates and company hiring teams.</p>
        </div>
        <label className="flex flex-col gap-1">
          <span className="label">Email</span>
          <input className="input" type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between"><span className="label">Password</span>
            <Link to="/forgot-password" className="font-mono text-label-sm text-primary hover:underline">Forgot password?</Link></span>
          <div className="relative">
            <input className="input pr-10" type={show ? "text" : "password"} autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface">
              <Icon n={show ? "visibility_off" : "visibility"} className="text-lg" />
            </button>
          </div>
        </label>
        {error && <ErrorBox msg={error} />}
        <button className="btn-primary h-11" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="login" />} Sign in</button>

        <div className="grid grid-cols-2 gap-space-sm">
          <Link to="/register" className="card-tight hover:bg-surface-container-high flex flex-col gap-1">
            <Icon n="person_add" className="text-secondary" />
            <span className="text-body-md font-semibold">I'm looking for a job</span>
            <span className="font-mono text-label-sm text-on-surface-variant">Create a candidate account</span>
          </Link>
          <Link to="/register/company" className="card-tight hover:bg-surface-container-high flex flex-col gap-1">
            <Icon n="domain_add" className="text-primary" />
            <span className="text-body-md font-semibold">I'm hiring</span>
            <span className="font-mono text-label-sm text-on-surface-variant">Register your company</span>
          </Link>
        </div>
        {demo.accounts.length > 0 && demo.password && (
          <details className="card-tight">
            <summary className="label cursor-pointer">Demo accounts (password {demo.password})</summary>
            <div className="mt-space-sm flex flex-col gap-1">
              {demo.accounts.map((d) => (
                <button type="button" key={d.email} className="flex items-center justify-between btn-ghost"
                  onClick={() => { setEmail(d.email); setPassword(demo.password!); }}>
                  <span>{d.label}</span><span className="text-on-surface">{d.email}</span>
                </button>
              ))}
            </div>
          </details>
        )}
        <Link className="font-mono text-label-sm text-on-surface-variant hover:text-primary flex items-center gap-1" to="/careers">
          <Icon n="work" className="text-sm" />Browse open roles without signing in
        </Link>
      </form>
    </AuthFrame>
  );
}
