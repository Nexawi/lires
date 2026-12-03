import type { CandidateApplication } from "../api/types";
import { cls, dateTime } from "../lib/format";
import { Icon } from "../ui";

const STEPS = [
  { key: "received", label: "Received" },
  { key: "processing", label: "AI screening" },
  { key: "evaluated", label: "Under review" },
  { key: "shortlisted", label: "Shortlisted" },
  { key: "interview", label: "Interview" },
  { key: "hired", label: "Offer" },
];
const TERMINAL: Record<string, { label: string; icon: string; tone: string }> = {
  rejected: { label: "Not selected", icon: "do_not_disturb_on", tone: "text-critical" },
  withdrawn: { label: "Withdrawn", icon: "undo", tone: "text-ink-3" },
  failed: { label: "Needs attention: we couldn't read the CV", icon: "error", tone: "text-flag-low" },
};

/** One application's route: Received → AI screening → Under review → Shortlisted → Interview → Offer. */
export function StageTimeline({ app }: { app: CandidateApplication }) {
  const when = (key: string) => [...app.timeline].reverse().find((t) => t.status === key)?.at;
  const terminal = TERMINAL[app.status];
  const reached = Math.max(
    STEPS.findIndex((s) => s.key === (app.status === "hold" ? "evaluated" : app.status)),
    ...app.timeline.map((t) => STEPS.findIndex((s) => s.key === t.status)),
  );
  const current = !terminal && app.status !== "hired" ? reached : -1;
  return (
    <div>
      <ol className="grid grid-cols-6" aria-label="Application progress">
        {STEPS.map((s, i) => {
          const done = i < reached || (i === reached && (!!terminal || app.status === "hired"));
          const now = i === current;
          return (
            <li key={s.key} className="relative flex flex-col items-start" aria-current={now ? "step" : undefined}>
              {i > 0 && <span aria-hidden className={cls("absolute right-[calc(100%-6px)] top-[5px] h-[2px] w-[calc(100%-12px)]", i <= reached ? "bg-accent" : "bg-line")} />}
              <span aria-hidden className={cls("relative z-[1] h-3 w-3 rounded-full border-2",
                done ? "border-accent bg-accent" : now ? "border-accent bg-surface ring-4 ring-accent/20" : "border-line-strong bg-surface")} />
              <span className={cls("mt-2 hidden pr-2 text-sm sm:block", now ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}>{s.label}</span>
              {when(s.key) && <span className="num hidden text-xs text-ink-3 sm:block">{dateTime(when(s.key))}</span>}
            </li>
          );
        })}
      </ol>
      {current >= 0 && <p className="mt-2 text-sm font-medium sm:hidden">{STEPS[current].label}</p>}
      {app.status === "hold" && <p className="mt-3 flex items-center gap-1.5 text-sm text-flag-low"><Icon n="pause_circle" className="text-[18px]" />On hold for now</p>}
      {terminal && <p className={cls("mt-3 flex items-center gap-1.5 text-sm font-medium", terminal.tone)}>
        <Icon n={terminal.icon} className="text-[18px]" />{terminal.label}
        {when(app.status) && <span className="num font-normal text-ink-3">· {dateTime(when(app.status))}</span>}</p>}
    </div>
  );
}
