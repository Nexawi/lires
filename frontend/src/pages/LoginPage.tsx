import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { errMsg } from "../api/client";
import { keys } from "../api/keys";
import { useApi } from "../api/query";
import { useAuth } from "../lib/auth";
import { Button, Field, FormAlert, Icon, Input } from "../ui";
import { AuthFrame, AuthHeading, PasswordInput } from "./auth/AuthFrame";

type Demo = { accounts: { label: string; email: string }[]; password: string | null };

/** Universal sign-in: the role comes from the account, so there is no role picker. */
export default function LoginPage() {
  const { user, home, login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // demo quick sign-in: shown only while the seeded demo accounts exist (SHOW_DEMO_ACCOUNTS not false)
  const demo = useApi<Demo>(keys.demoAccounts(), "/public/demo-accounts");

  if (user) return <Navigate to={next && next.startsWith("/") ? next : home} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await login(email, password);
      nav(next && next.startsWith("/") && !next.startsWith("//") ? next : r.home, { replace: true });
    } catch (err) { setError(errMsg(err, "Sign-in failed")); } finally { setBusy(false); }
  }

  const accounts = demo.data?.password ? demo.data.accounts : [];
  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
        <AuthHeading title="Sign in to LIRES" summary="One sign-in for candidates and company hiring teams." />
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="username" required value={email}
          onChange={(e) => setEmail(e.target.value)} />}</Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="login-password" className="text-sm font-medium">Password</label>
            <Link to="/forgot-password" className="text-sm text-accent hover:underline">Forgot password?</Link>
          </div>
          <PasswordInput id="login-password" value={password} onChange={setPassword} />
        </div>
        {error && <FormAlert message={error} />}
        <Button type="submit" variant="primary" busy={busy} className="h-10">Sign in</Button>
      </form>

      <div className="grid grid-cols-2 gap-3">
        {[["/register", "person_add", "Looking for a job", "Create a candidate account"],
          ["/register/company", "domain_add", "Hiring", "Register your company"]].map(([to, icon, t, s]) => (
          <Link key={to} to={to} className="rounded-panel border border-line bg-surface px-4 py-3 hover:border-accent/50 hover:bg-surface-2">
            <Icon n={icon} className="text-[20px] text-accent" />
            <div className="mt-1 text-base font-medium">{t}</div>
            <div className="text-sm text-ink-3">{s}</div>
          </Link>
        ))}
      </div>

      {accounts.length > 0 && (
        <section aria-label="Demo accounts" className="rounded-panel border border-line bg-surface">
          <div className="flex items-baseline justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-base font-medium">Demo accounts</h2>
            <span className="text-sm text-ink-3">Password <span className="num">{demo.data!.password}</span></span>
          </div>
          <ul className="divide-y divide-line">
            {accounts.map((d) => (
              <li key={d.email} className="flex items-center gap-3 px-4 py-2">
                <span className="w-24 shrink-0 text-sm text-ink-2">{d.label}</span>
                <span className="min-w-0 flex-1 truncate text-base" title={d.email}>{d.email}</span>
                <Button size="sm" variant="ghost" aria-label={`Use ${d.label} account`}
                  onClick={() => { setEmail(d.email); setPassword(demo.data!.password!); }}>Use</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Link to="/careers" className="inline-flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-accent">
        <Icon n="work" className="text-[16px]" />Browse open roles without signing in
      </Link>
    </AuthFrame>
  );
}
