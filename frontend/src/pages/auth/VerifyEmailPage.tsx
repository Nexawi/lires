import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errMsg, tokenStore } from "../../api/client";
import { useAuth } from "../../lib/auth";
import { FormAlert, Icon, SkeletonText } from "../../ui";
import { AuthFrame, AuthHeading } from "./AuthFrame";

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

  const back = <Link to={user ? home : "/login"} className="inline-flex h-10 items-center justify-center rounded-control bg-accent px-4 font-medium text-accent-ink">
    {user ? "Continue to LIRES" : "Sign in"}</Link>;
  return (
    <AuthFrame>
      {state === "busy" && <><AuthHeading title="Verifying your email" /><SkeletonText lines={2} /></>}
      {state === "ok" && <>
        <Icon n="verified" className="text-[32px] text-positive" />
        <AuthHeading title="Email verified" summary="Thanks, your account is fully set up." />{back}
      </>}
      {state === "err" && <>
        <AuthHeading title="This link didn't work" />
        <FormAlert message={msg} />
        <Link to={user ? home : "/login"} className="text-accent hover:underline">{user ? "Back to LIRES" : "Sign in to request a new link"}</Link>
      </>}
    </AuthFrame>
  );
}
