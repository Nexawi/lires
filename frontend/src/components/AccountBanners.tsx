import { useState } from "react";
import { api, errMsg } from "../api/client";
import { useAuth } from "../lib/auth";
import { Icon, useToast } from "./ui";

/** Unverified email and pending-company notices, shown at the top of every signed-in page. */
export function AccountBanners() {
  const { user } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState(false);
  if (!user) return null;

  async function resend() {
    try { await api.post("/auth/resend-verification"); setSent(true); toast("Verification email sent"); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  return (
    <div className="flex flex-col gap-space-xs px-gutter pt-space-sm">
      {!user.email_verified && (
        <div className="flex flex-wrap items-center gap-space-sm px-space-md py-space-sm rounded-lg bg-tertiary/10 border border-tertiary/30 text-body-sm">
          <Icon n="mark_email_unread" className="text-tertiary" />
          <span className="flex-1 min-w-[200px]">
            Verify your email to {user.role === "candidate" ? "apply for jobs" : "publish jobs"}. We sent a link to <b>{user.email}</b>.
          </span>
          <button className="btn-ghost" onClick={resend} disabled={sent}>{sent ? "Sent" : "Resend link"}</button>
        </div>
      )}
      {user.company?.status === "pending" && (
        <div className="flex items-center gap-space-sm px-space-md py-space-sm rounded-lg bg-primary-container/15 border border-primary/30 text-body-sm">
          <Icon n="hourglass_top" className="text-primary" />
          <span><b>{user.company.name}</b> is awaiting approval by the platform administrator. You can set up your company profile and prepare draft jobs meanwhile.</span>
        </div>
      )}
    </div>
  );
}
