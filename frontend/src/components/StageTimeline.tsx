import type { CandidateApplication } from "../api/types";
import { cls, dateTime } from "../lib/format";
import { Icon } from "./ui";

const STEPS = [
  { key: "received", label: "Received", icon: "inbox" },
  { key: "processing", label: "AI screening", icon: "neurology" },
  { key: "evaluated", label: "Under review", icon: "rate_review" },
  { key: "shortlisted", label: "Shortlisted", icon: "star" },
  { key: "interview", label: "Interview", icon: "event" },
  { key: "hired", label: "Offer", icon: "workspace_premium" },
];
const TERMINAL: Record<string, { label: string; icon: string; tone: string }> = {
  rejected: { label: "Not selected", icon: "do_not_disturb_on", tone: "text-error" },
  withdrawn: { label: "Withdrawn", icon: "undo", tone: "text-outline" },
  failed: { label: "Needs attention", icon: "error", tone: "text-tertiary" },
};

/** Progress of one application: Received → AI screening → Under review → Shortlisted → Interview → Offer. */
export function StageTimeline({ app, compact = false }: { app: CandidateApplication; compact?: boolean }) {
  const when = (key: string) => [...app.timeline].reverse().find((t) => t.status === key)?.at;
  const terminal = TERMINAL[app.status];
  // furthest step reached, from the current status and the history (on hold stays at "Under review")
  const reached = Math.max(
    STEPS.findIndex((s) => s.key === (app.status === "hold" ? "evaluated" : app.status)),
    ...app.timeline.map((t) => STEPS.findIndex((s) => s.key === t.status)),
  );
  return (
    <div className="flex flex-col gap-space-sm">
      <ol className="flex items-start w-full">
        {STEPS.map((s, i) => {
          const done = i < reached || (i === reached && (terminal || app.status === "hired"));
          const current = i === reached && !terminal && app.status !== "hired";
          return (
            <li key={s.key} className="flex-1 flex flex-col items-center relative min-w-0">
              {i > 0 && <span className={cls("absolute top-4 right-1/2 w-full h-0.5", i <= reached ? "bg-secondary" : "bg-surface-container-highest")} />}
              <span className={cls("relative z-10 w-8 h-8 rounded-full flex items-center justify-center",
                done ? "bg-secondary text-on-secondary" : current ? "bg-primary-container text-white ring-4 ring-primary/20" : "bg-surface-container-highest text-outline")}>
                <Icon n={done ? "check" : s.icon} className={cls("text-base", current && app.status === "processing" && "animate-pulse")} />
              </span>
              {!compact && <span className={cls("mt-1 text-center font-mono text-label-sm hidden sm:block", current ? "text-primary" : done ? "text-on-surface" : "text-outline")}>{s.label}</span>}
              {!compact && when(s.key) && <span className="text-center font-mono text-[10px] text-outline hidden sm:block">{dateTime(when(s.key))}</span>}
            </li>
          );
        })}
      </ol>
      {!compact && !terminal && reached >= 0 && (  // phones: the step labels are hidden, so name the current step here
        <div className="sm:hidden font-mono text-label-md text-primary">
          {app.status === "hired" ? "Offer" : STEPS[reached].label}{when(STEPS[reached].key) && <span className="text-outline"> · {dateTime(when(STEPS[reached].key))}</span>}
        </div>
      )}
      {terminal && (
        <div className={cls("flex items-center gap-space-xs font-mono text-label-md", terminal.tone)}>
          <Icon n={terminal.icon} className="text-base" />{terminal.label}{when(app.status) && <span className="text-outline">· {dateTime(when(app.status))}</span>}
        </div>
      )}
      {app.status === "hold" && <div className="font-mono text-label-md text-tertiary flex items-center gap-1"><Icon n="pause_circle" className="text-base" />On hold</div>}
    </div>
  );
}
