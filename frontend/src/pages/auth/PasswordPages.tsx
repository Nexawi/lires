import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errMsg } from "../../api/client";
import { ErrorBox, Icon, Spinner, useToast } from "../../components/ui";
import { AuthFrame, PasswordInput } from "./AuthFrame";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try { await api.post("/auth/forgot-password", { email }); setDone(true); }
    catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <AuthFrame>
      {done ? (
        <div className="card flex flex-col gap-space-sm">
          <Icon n="forward_to_inbox" className="text-4xl text-secondary" />
          <h2 className="text-headline-lg">Check your inbox</h2>
          <p className="text-body-md text-on-surface-variant">If an account exists for <b>{email}</b>, we've sent a link to reset the password. It works once and expires in an hour.</p>
          <Link to="/login" className="btn-outline self-start">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-space-md">
          <div><span className="label">Account recovery</span><h2 className="text-headline-lg mt-1">Forgot your password?</h2>
            <p className="text-body-sm text-on-surface-variant mt-1">Enter your email and we'll send you a reset link.</p></div>
          <label className="flex flex-col gap-1"><span className="label">Email</span>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          {error && <ErrorBox msg={error} />}
          <button className="btn-primary h-11" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="mail" />} Send reset link</button>
          <Link to="/login" className="font-mono text-label-sm text-primary hover:underline">Back to sign in</Link>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw !== confirm) { setError("Passwords don't match"); return; }
    setBusy(true); setError("");
    try {
      await api.post("/auth/reset-password", { token: params.get("token") || "", password: pw });
      toast("Password updated — sign in with your new password");
      nav("/login", { replace: true });
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-space-md">
        <div><span className="label">Account recovery</span><h2 className="text-headline-lg mt-1">Choose a new password</h2></div>
        <label className="flex flex-col gap-1"><span className="label">New password (8+ characters)</span>
          <PasswordInput value={pw} onChange={setPw} autoComplete="new-password" /></label>
        <label className="flex flex-col gap-1"><span className="label">Confirm new password</span>
          <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" /></label>
        {error && <ErrorBox msg={error} />}
        <button className="btn-primary h-11" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="lock_reset" />} Update password</button>
      </form>
    </AuthFrame>
  );
}
