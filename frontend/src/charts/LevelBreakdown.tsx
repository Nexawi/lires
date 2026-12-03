/** One candidate against every level in detail: this job's applicants, the company and the market.
 * Each comparison has its own kind of chart, and every chart can be read as a table. Hand-drawn SVG only. */
import { ReactNode, useState } from "react";
import type { Benchmark } from "../api/types";
import { cls, date, fmt } from "../lib/format";
import { Button } from "../ui";
import { DataTable } from "./ChartFrame";
import { companyFacts, criteriaLevels, estimated, FactRow, histogram, jobFacts, marketFacts, skillLevels, tooFew } from "./levelDetail";
import { signed } from "./Levels";
import { BoxPlot } from "./mini/BoxPlot";
import { BulletChart } from "./mini/BulletChart";
import { DivergingBars } from "./mini/DivergingBars";
import { Histogram } from "./mini/Histogram";
import { QuadrantScatter } from "./mini/QuadrantScatter";
import { Radar } from "./mini/Radar";
import { SalaryBand } from "./mini/SalaryBand";

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function Facts({ title, rows }: { title: string; rows: FactRow[] }) {
  return (
    <table className="w-full border-collapse text-base" aria-label={`${title}: figures`}>
      <thead><tr className="border-b border-line text-xs text-ink-3">
        <th scope="col" className="h-8 pr-3 text-left font-medium">Measure</th>
        <th scope="col" className="h-8 px-3 text-right font-medium">This candidate</th>
        <th scope="col" className="h-8 px-3 text-right font-medium">Compared with</th>
        <th scope="col" className="h-8 pl-3 text-right font-medium">Difference</th></tr></thead>
      <tbody>{rows.map((r) => {
        const worse = r.diff != null && (r.lowerIsBetter ? r.diff > 0 : r.diff < 0);
        return (
          <tr key={r.label} className="border-b border-line last:border-0 align-top">
            <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-2">{r.label}</th>
            <td className="num py-2 px-3 text-right">{r.value}</td>
            <td className="py-2 px-3 text-right"><span className="num block">{r.reference || "—"}</span>
              {r.note && <span className="block text-sm text-ink-3">{r.note}</span>}</td>
            <td className={cls("num py-2 pl-3 text-right font-medium", worse ? "text-flag-low" : "text-ink")}>
              {r.diff == null ? "—" : `${signed(r.diff, r.unit === "%" ? 0 : 1)}${r.unit ?? ""}`}</td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/** A chart with a small heading and its own table view. */
function Figure({ title, note, head, rows, children }: { title: string; note?: ReactNode; head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className="border-t border-line pt-4">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <div><h4 className="text-base font-semibold">{title}</h4>{note && <p className="text-sm text-ink-3">{note}</p>}</div>
        <Button size="sm" variant="ghost" icon={asTable ? "monitoring" : "table"} aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? "Show as chart" : "Show as table"}</Button>
      </div>
      {asTable ? <div className="overflow-x-auto"><DataTable caption={title} head={head} rows={rows} /></div> : children}
    </div>
  );
}

function Level({ title, rows, children }: { title: string; rows: FactRow[]; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex break-inside-avoid flex-col gap-5 rounded-panel border border-line bg-surface p-5">
      <h3 className="text-md font-semibold">{title}</h3>
      <Facts title={title} rows={rows} />
      {children}
    </section>
  );
}

export function LevelBreakdown({ benchmark: b, score, jobScores }: { benchmark: Benchmark; score: number | null; jobScores: number[] }) {
  const s = score ?? 0;
  const crit = criteriaLevels(b);
  const skills = skillLevels(b);
  const o = b.organizational ?? ({} as Benchmark["organizational"]);
  const m = b.market ?? ({} as Benchmark["market"]);
  const bins = histogram(b.local?.scores ?? jobScores, s);
  const est = estimated(b);
  const ownSalary = num(m.salary_used) && !est ? m.salary_used : null;
  const box = num(o.p25) && num(o.p75) && num(o.org_median) ? { p25: o.p25, median: o.org_median, p75: o.p75 } : null;
  const coSkills = skills.filter((k) => k.company != null);
  const mkSkills = skills.filter((k) => k.market != null && k.prevalence != null);
  const salaryBand = num(m.salary_p25) && num(m.salary_p50) && num(m.salary_p75);
  const others = o.other_applications ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Level title="This job" rows={jobFacts(b, s)}>
        <Figure title="Among this job's applicants" note="How many applicants scored in each band of ten points"
          head={["Band", "Applicants"]} rows={bins.map((x) => [`${x.from}–${x.to}${x.mine ? " (this candidate)" : ""}`, x.count])}>
          <Histogram label="Scores among this job's applicants" bins={bins} threshold={b.local?.threshold ?? null} />
        </Figure>
        {crit.length > 0 && <Figure title="Criteria" note="Heaviest first"
          head={["Criterion", "Weight", "This candidate", "Job average", "Middle half"]}
          rows={crit.map((c) => [c.name, `${fmt(c.weight, 0)}%`, fmt(c.score), fmt(c.job), c.jobBand ? `${fmt(c.jobBand[0])}–${fmt(c.jobBand[1])}` : "—"])}>
          <BulletChart label="Criteria against the job" rows={crit} />
        </Figure>}
      </Level>

      <Level title="Your company" rows={companyFacts(b, s)}>
        <Figure title="Spread across the company" note={`All ${o.population ?? 0} scored applications at your company`}
          head={["Measure", "Score"]} rows={[["Middle half", box ? `${fmt(box.p25)}–${fmt(box.p75)}` : tooFew(o.population ?? 0)], ["Median", box ? fmt(box.median) : "—"],
            ["This candidate", fmt(score)], ["Moved forward (avg)", num(o.advanced?.avg) ? fmt(o.advanced!.avg) : tooFew(o.advanced?.count ?? 0)],
            ["Hired (avg)", num(o.hired?.avg) ? fmt(o.hired!.avg) : tooFew(o.hired?.count ?? 0)]]}>
          <BoxPlot label="Spread across the company" stats={box} markers={[
            { key: "me", label: "This candidate", value: score },
            { key: "advanced", label: "Moved forward (avg)", value: o.advanced?.avg ?? null, missing: tooFew(o.advanced?.count ?? 0) },
            { key: "hired", label: "Hired (avg)", value: o.hired?.avg ?? null, missing: tooFew(o.hired?.count ?? 0) }]} />
        </Figure>
        {crit.length > 0 && <Figure title="Criteria against the company" note="Applicants for any of your jobs with a criterion of the same name"
          head={["Criterion", "This candidate", "Company average", "People"]}
          rows={crit.map((c) => [c.name, fmt(c.score), c.company != null ? fmt(c.company) : tooFew(c.companyCount), c.companyCount])}>
          <Radar label="Criteria against the company" axes={crit.map((c) => ({ name: c.name, a: c.score, b: c.company }))} aLabel="This candidate" bLabel="Company average" />
        </Figure>}
        <Figure title="Skills against the company" note={coSkills.length < skills.length ? `${skills.length - coSkills.length} skill${skills.length - coSkills.length === 1 ? "" : "s"} held by fewer than 4 of your applicants left out` : "Against the average of your applicants who list the skill"}
          head={["Skill", "This candidate", "Company average", "Listed by"]}
          rows={skills.map((k) => [k.skill, fmt(k.candidate), k.company != null ? fmt(k.company) : tooFew(k.holders), `${k.holders} of ${k.population}`])}>
          {coSkills.length ? <DivergingBars label="Skills against the company" rows={coSkills.map((k) => ({ label: k.skill, diff: Math.round((k.candidate - k.company!) * 10) / 10 }))} />
            : <p className="text-base text-ink-2">Too few of your applicants list these skills to compare.</p>}
        </Figure>
        {others.length > 0 && <div className="border-t border-line pt-4">
          <h4 className="mb-2 text-base font-semibold">Other applications here</h4>
          <ul className="flex flex-col gap-1 text-base">{others.map((x) => <li key={x.job_code + x.job_title} className="flex justify-between gap-4">
            <span>{x.job_title}</span><span className="num text-ink-2">{fmt(x.score)} · {x.status}</span></li>)}</ul>
        </div>}
      </Level>

      <Level title="The market" rows={marketFacts(b, s)}>
        <Figure title="Salary against the market" note="Monthly salary for this role"
          head={["Measure", "BHD a month"]} rows={[["Market p25", fmt(m.salary_p25, 0)], ["Market median", fmt(m.salary_p50, 0)], ["Market p75", fmt(m.salary_p75, 0)],
            ["This candidate", ownSalary != null ? fmt(ownSalary, 0) : "No salary given"]]}>
          {salaryBand ? <SalaryBand label="Salary against the market" p25={m.salary_p25} p50={m.salary_p50} p75={m.salary_p75} salary={ownSalary} />
            : <p className="text-base text-ink-2">No market salary figures for this role.</p>}
          {salaryBand && ownSalary == null && <p className="mt-1 text-sm text-ink-3">
            {est ? "No salary on the CV, so cost per point uses the market median as an estimate." : "No salary given for this candidate."}</p>}
        </Figure>
        <Figure title="Skills against the market" note="Across: how common the skill is. Up: how far above the market this candidate is."
          head={["Skill", "This candidate", "Market", "Difference", "Market profiles listing it"]}
          rows={skills.map((k) => [k.skill, fmt(k.candidate), fmt(k.market), k.market != null ? signed(k.candidate - k.market) : "—", k.prevalence != null ? `${fmt(k.prevalence * 100, 0)}%` : "—"])}>
          {mkSkills.length ? <QuadrantScatter label="Skills against the market" points={mkSkills.map((k) => ({ label: k.skill, x: k.prevalence! * 100, y: Math.round((k.candidate - k.market!) * 10) / 10 }))} />
            : <p className="text-base text-ink-2">No market figures for these skills.</p>}
        </Figure>
        {m.source && <p className="text-sm text-ink-3">Market figures: {m.source}{m.fetched_at ? `, ${date(m.fetched_at)}` : ""}</p>}
      </Level>
    </div>
  );
}
