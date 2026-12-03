import { useState } from "react";
import { api, errMsg } from "../api/client";
import { useAuth } from "../lib/auth";
import { Button, Icon, useToast } from "../ui";

/** Unverified email and pending-company notices, shown at the top of every signed-in page. */
export function AccountBanners() {
  const { user } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState(false);
  if (!user || (user.email_verified && user.company?.status !== "pending")) return null;

  async function resend() {
    try { await api.post("/auth/resend-verification"); setSent(true); toast("Verification email sent"); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  return (
    <div className="mb-6 flex flex-col gap-2">
      {!user.email_verified && (
        <div className="flex flex-wrap items-center gap-3 rounded-panel border border-flag-low/30 bg-flag-low-soft px-4 py-2.5 text-base">
          <Icon n="mark_email_unread" className="text-[20px] text-flag-low" />
          <span className="min-w-[220px] flex-1">
            Verify your email to {user.role === "candidate" ? "apply for jobs" : "publish jobs"}. We sent a link to <b>{user.email}</b>.
          </span>
          <Button size="sm" variant="ghost" onClick={resend} disabled={sent}>{sent ? "Sent" : "Resend link"}</Button>
        </div>
      )}
      {user.company?.status === "pending" && (
        <div className="flex items-center gap-3 rounded-panel border border-accent/25 bg-accent-soft px-4 py-2.5 text-base">
          <Icon n="hourglass_top" className="text-[20px] text-accent" />
          <span><b>{user.company.name}</b> is waiting for approval by the platform administrator. You can set up the company profile and prepare draft jobs meanwhile.</span>
        </div>
      )}
    </div>
  );
}
