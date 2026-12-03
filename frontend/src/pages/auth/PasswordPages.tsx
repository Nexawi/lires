import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errMsg } from "../../api/client";
import { Button, Field, FormAlert, Icon, Input, useToast } from "../../ui";
import { AuthFrame, AuthHeading, PasswordInput } from "./AuthFrame";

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
      {done ? <>
        <Icon n="forward_to_inbox" className="text-[32px] text-accent" />
        <AuthHeading title="Check your inbox" summary={`If an account exists for ${email}, we've sent a link to reset the password. It works once and expires in an hour.`} />
        <Link to="/login" className="text-accent hover:underline">Back to sign in</Link>
      </> : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <AuthHeading title="Forgot your password?" summary="Enter your email and we'll send you a reset link." />
          <Field label="Email">{(id) => <Input id={id} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />}</Field>
          {error && <FormAlert message={error} />}
          <Button type="submit" variant="primary" busy={busy} className="h-10">Send reset link</Button>
          <Link to="/login" className="text-sm text-accent hover:underline">Back to sign in</Link>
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
    if (pw !== confirm) { setError("The passwords don't match"); return; }
    setBusy(true); setError("");
    try {
      await api.post("/auth/reset-password", { token: params.get("token") || "", password: pw });
      toast("Password updated. Sign in with your new password.");
      nav("/login", { replace: true });
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <AuthFrame>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <AuthHeading title="Choose a new password" />
        <Field label="New password" hint="8 or more characters">{(id, d) => <PasswordInput id={id} describedBy={d} value={pw} onChange={setPw} autoComplete="new-password" />}</Field>
        <Field label="Confirm new password">{(id) => <PasswordInput id={id} value={confirm} onChange={setConfirm} autoComplete="new-password" />}</Field>
        {error && <FormAlert message={error} />}
        <Button type="submit" variant="primary" busy={busy} className="h-10">Update password</Button>
      </form>
    </AuthFrame>
  );
}
