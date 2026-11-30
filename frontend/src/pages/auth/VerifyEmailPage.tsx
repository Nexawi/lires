import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errMsg, tokenStore } from "../../api/client";
import { ErrorBox, Icon, Spinner } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { AuthFrame } from "./AuthFrame";

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { user, home, refresh } = useAuth();
  const [state, setState] = useState<"busy" | "ok" | "err">("busy");
  const [msg, setMsg] = useState("");
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api.post("/auth/verify-email", { token: params.get("token") || "" })
      .then(() => { setState("ok"); if (tokenStore.get()) refresh().catch(() => {}); })
      .catch((e) => { setState("err"); setMsg(errMsg(e)); });
  }, [params, refresh]);

  return (
    <AuthFrame>
      <div className="card flex flex-col gap-space-md items-start">
        {state === "busy" && <><Spinner className="text-2xl" /><p>Verifying your email…</p></>}
        {state === "ok" && <>
          <Icon n="verified" className="text-4xl text-secondary" />
          <h2 className="text-headline-lg">Email verified</h2>
          <p className="text-body-md text-on-surface-variant">Thanks — your account is fully set up.</p>
          <Link className="btn-primary" to={user ? home : "/login"}>{user ? "Continue" : "Sign in"}</Link>
        </>}
        {state === "err" && <>
          <ErrorBox msg={msg} />
          <Link className="btn-outline" to={user ? home : "/login"}>{user ? "Back to LIRES" : "Sign in to request a new link"}</Link>
        </>}
      </div>
    </AuthFrame>
  );
}
