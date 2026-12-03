import { Link } from "react-router-dom";
import type { BoardJob } from "../api/types";
import { date } from "../lib/format";
import { Icon, Truncate } from "../ui";

/** One open role in a job list (public careers page and the candidate job board). */
export function JobRow({ j, to }: { j: BoardJob; to: string }) {
  const meta = [j.location || j.company_location, j.employment_type || "Full-time",
    j.min_experience ? `${j.min_experience}+ years` : null].filter(Boolean).join(" · ");
  return (
    <li>
      <Link to={to} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-5 py-4 hover:bg-surface-2 focus-visible:bg-surface-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Truncate text={j.title} className="text-md font-semibold text-ink" />
            {j.applied && <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-positive-soft px-1.5 text-sm font-medium text-positive">
              <Icon n="check" className="text-[14px]" />Applied</span>}
          </div>
          <div title={`${j.company_name}${j.company_industry ? ` · ${j.company_industry}` : ""}`} className="truncate text-base text-ink-2">{j.company_name}{j.company_industry ? ` · ${j.company_industry}` : ""}</div>
          <div title={meta} className="mt-1 truncate text-sm text-ink-3">{meta}</div>
        </div>
        <div className="hidden max-w-[320px] flex-wrap justify-end gap-1.5 md:flex">
          {j.key_skills.slice(0, 4).map((s) => <span key={s} className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 text-sm text-ink-2">{s}</span>)}
        </div>
        <div className="col-span-2 text-sm text-ink-3 md:col-span-1 md:col-start-2 md:text-right"><span className="num">Posted {date(j.posted)}</span></div>
      </Link>
    </li>
  );
}
