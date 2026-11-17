import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { ErrorBox, Icon, Spinner } from "../components/ui";
import { cls, dateTime } from "../lib/format";
import { PublicShell } from "./ApplyPage";

interface Status { tracking_code: string; candidate_name: string; job_title: string; job_code: string; submitted_at: string; closed: boolean;
  needs_attention: boolean; message: string; stages: { key: string; label: string; state: "done" | "current" | "upcoming" }[] }

export default function StatusPage() {
  const [sp] = useSearchParams();
  const [code, setCode] = useState(sp.get("code") || "");
  const [email, setEmail] = useState(sp.get("email") || "");
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function lookup(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true); setError("");
    try { const r = await api.get("/public/status", { params: { code, email } }); setS(r.data); } catch (err) { setS(null); setError(errMsg(err)); } finally { setBusy(false); }
  }
  useEffect(() => { if (code && email) lookup(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PublicShell>
      <div className="max-w-3xl mx-auto px-gutter py-space-xl flex flex-col gap-space-lg">
        <div><span className="label">Application status tracker</span><h1 className="text-headline-xl mt-1">Where is my application?</h1>
          <p className="text-body-md text-on-surface-variant mt-space-xs">Enter the tracking code you received and the email you applied with.</p></div>
        <form onSubmit={lookup} className="card grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-space-sm items-end">
          <label className="flex flex-col gap-1"><span className="label">Tracking code</span><input className="input font-mono uppercase" required placeholder="LRS-XXXXXX" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="label">Email</span><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="search" />}Check</button>
        </form>
        {error && <ErrorBox msg={error} />}
        {s && (
          <div className="card flex flex-col gap-space-lg">
            <div className="flex items-start justify-between gap-space-md flex-wrap">
              <div><div className="text-headline-md">{s.job_title}</div><div className="font-mono text-label-sm text-on-surface-variant">{s.job_code} · {s.candidate_name} · submitted {dateTime(s.submitted_at)}</div></div>
              <span className="font-mono text-label-lg text-primary bg-surface-container-lowest px-space-md py-1 rounded-lg">{s.tracking_code}</span>
            </div>
            <ol className="relative flex flex-col gap-space-md ml-3">
              {s.stages.map((st, i) => (
                <li key={st.key} className="flex items-center gap-space-md">
                  <span className={cls("w-8 h-8 -ml-4 rounded-full flex items-center justify-center z-10",
                    s.closed && st.state !== "done" ? "bg-surface-container-highest text-outline" :
                    st.state === "done" ? "bg-secondary text-on-secondary" : st.state === "current" ? "bg-primary-container text-white ring-4 ring-primary-container/30" : "bg-surface-container-highest text-outline")}>
                    <Icon n={st.state === "done" ? "check" : st.state === "current" ? "radio_button_checked" : "circle"} className="text-base" /></span>
                  <div className="flex flex-col"><span className={cls("text-headline-sm", st.state === "upcoming" ? "text-outline" : "text-on-surface")}>{st.label}</span>
                    {st.state === "current" && !s.closed && <span className="font-mono text-label-sm text-primary">Current stage</span>}</div>
                  {i < s.stages.length - 1 && <span className="sr-only">then</span>}
                </li>
              ))}
            </ol>
            <div className={cls("p-space-md rounded-lg flex items-start gap-space-sm text-body-sm",
              s.closed ? "bg-surface-container" : s.needs_attention ? "bg-error-container/20 text-error" : "bg-secondary-container/10 text-on-surface")}>
              <Icon n={s.closed ? "info" : s.needs_attention ? "error" : "schedule"} className="text-lg" />{s.message}</div>
            <p className="font-mono text-label-sm text-outline">Scores and internal evaluations are confidential to the hiring team. To request deletion of your data, contact the HR department quoting your tracking code.</p>
          </div>
        )}
      </div>
    </PublicShell>
  );
}
