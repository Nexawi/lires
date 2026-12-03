import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Application, Candidate, Skill } from "../api/types";
import { InterviewDialog } from "../components/InterviewDialog";
import { CvViewer } from "../cv/CvViewer";
import { LevelBreakdown } from "../charts/LevelBreakdown";
import { LevelRows, levelsOf } from "../charts/Levels";
import { useAuth } from "../lib/auth";
import { bhd, date, dateTime, EDU, EDU_LABEL, fmt } from "../lib/format";
import { rangeFlag } from "../lib/stats";
import { Button, Dialog, EmptyState, ErrorState, Field, Flag, FormAlert, Icon, Input, PageHeader, PageSkeleton, Panel, Section,
  Select, SkeletonText, StatusBadge, Tabs, useToast } from "../ui";
import { downloadReport, PoolScore, poolOf, StageActions, useActiveInterview } from "./staff/shared";

type Tab = "evaluation" | "comparison" | "cv" | "activity";

export default function CandidatePage() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>((sp.get("tab") as Tab) || "evaluation");
  const [plan, setPlan] = useState(false);
  const [busy, setBusy] = useState(false);
  const cq = useApi<{ candidate: Candidate }>(keys.candidate(id!), `/candidates/${id}`);
  const c = cq.data?.candidate;
  const apps = c?.applications ?? [];
  const aid = Number(sp.get("app")) || apps[0]?.application_id || null;
  const aq = useApi<{ application: Application }>(keys.application(aid ?? 0), `/applications/${aid}`, {
    enabled: !!aid, refetchInterval: (d) => (d?.application.status === "processing" ? 3000 : false) });
  const a = aq.data?.application;
  const iv = useActiveInterview(aid);

  if (cq.isError) return <ErrorState message={errMsg(cq.error)} onRetry={() => cq.refetch()} />;
  if (!c) return <PageSkeleton variant="detail" />;

  const pick = (v: string) => { sp.set("app", v); setSp(sp, { replace: true }); };
  const show = (t: Tab) => { setTab(t); sp.set("tab", t); setSp(sp, { replace: true }); };
  async function report() {
    if (!a) return;
    setBusy(true);
    try { await downloadReport(a); } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(false); }
  }

  return (
    <>
      <Link to="/leaderboard" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent"><Icon n="arrow_back" className="text-[16px]" />Applicants</Link>
      <PageHeader title={c.name}
        summary={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {a && <StatusBadge status={a.status} />}
          <span>{[c.current_title, a?.job_title && `applied for ${a.job_title}`, a && date(a.submitted_at)].filter(Boolean).join(" · ")}</span>
        </span>}
        actions={<>
          {apps.length > 1 && <Select aria-label="Application" className="w-60" value={aid ?? ""} onChange={(e) => pick(e.target.value)}>
            {apps.map((x) => <option key={x.application_id} value={x.application_id}>{x.job_title}</option>)}</Select>}
          {a && a.suitability_score !== null && <Button variant="ghost" icon="download" busy={busy} onClick={report}>Report PDF</Button>}
          {a && a.suitability_score !== null && a.status !== "withdrawn" &&
            <Button variant="primary" icon="event" onClick={() => setPlan(true)}>{iv ? "Reschedule interview" : "Schedule interview"}</Button>}
        </>} />

      {a && <div className="mb-6"><StageActions a={a} /></div>}
      <Tabs label="Candidate" value={tab} onChange={show}
        tabs={[{ id: "evaluation", label: "Evaluation" }, { id: "comparison", label: "Comparison" }, { id: "cv", label: "CV and profile" }, { id: "activity", label: "Activity" }]} />
      <div className="pt-6" role="tabpanel">
        {tab === "evaluation" && (!aid ? <EmptyState icon="assignment" title="No application at your company" />
          : !a ? <SkeletonText lines={10} /> : <Evaluation a={a} onCompare={() => show("comparison")} />)}
        {tab === "comparison" && (!aid ? <EmptyState icon="assignment" title="No application at your company" />
          : !a ? <SkeletonText lines={10} />
          : !a.benchmark ? <EmptyState icon="query_stats" title="Not scored yet" hint="The comparison appears once the AI has scored this CV." />
          : <LevelBreakdown benchmark={a.benchmark} score={a.suitability_score} jobScores={a.pool?.score ?? []} />)}
        {tab === "cv" && <CvTab c={c} />}
        {tab === "activity" && <Activity a={a} apps={apps} current={aid} onPick={pick} />}
      </div>
      {a && <InterviewDialog open={plan} onClose={() => setPlan(false)} applicationId={a.application_id} existing={iv} candidateName={c.name}
        onDone={() => { queryClient.invalidateQueries({ queryKey: keys.interviews("all") }); aq.refetch(); }} />}
    </>
  );
}

function Evaluation({ a, onCompare }: { a: Application; onCompare: () => void }) {
  const ev = a.evaluation;
  if (a.status === "failed") return <FormAlert message={a.error || "This CV couldn't be read."} />;
  if (a.suitability_score === null || !ev) return <p className="text-base text-ink-2">The AI is still reading this CV{a.stage_note ? `: ${a.stage_note}` : "."}</p>;
  const score = poolOf(a.pool?.score);
  const car = poolOf(a.pool?.car);
  const carFlag = car.band ? rangeFlag(a.cost_to_ability_ratio, car.band) : null;
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-8">
        <Section title="Result" aside={score.band ? `Shaded: middle half of ${score.n} applicants` : "Too few applicants for a range"}>
          <div className="rounded-panel border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
              <div className="mb-2 flex items-baseline justify-between text-sm text-ink-2"><span>Suitability for {a.job?.title ?? a.job_title}</span>
                {ev.tier && <span>Grade {ev.tier}</span>}</div>
              <PoolScore value={a.suitability_score} pool={score} label="Score" size="md" />
              {ev.recommendation?.verdict && <p className="mt-3 text-base"><span className="font-medium">{ev.recommendation.verdict}.</span> <span className="text-ink-2">{ev.recommendation.action}</span></p>}
            </div>
            <ul className="divide-y divide-line">
              {ev.criteria.map((cr) => (
                <li key={cr.name} className="px-5 py-3">
                  <div className="mb-1.5 flex items-baseline justify-between gap-4 text-base"><span className="font-medium">{cr.name}</span><span className="num text-sm text-ink-3">weight {cr.weight}%</span></div>
                  <PoolScore value={cr.score} pool={poolOf(a.pool?.criteria[cr.name])} label={cr.name} />
                  {cr.evidence && <p className="mt-1.5 text-sm text-ink-2">{cr.evidence}</p>}
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </div>
      <div className="flex flex-col gap-8">
        {ev.summary && <Section title="Summary"><p className="max-w-[65ch] text-base">{ev.summary}</p></Section>}
        {a.benchmark && <Section title="Compared with" aside="Difference from this candidate's score">
          <div className="rounded-panel border border-line bg-surface px-5 py-4">
            <LevelRows score={a.suitability_score} levels={levelsOf(a.benchmark)} salaryDeltaPct={a.benchmark.market?.salary_delta_pct} />
            <Button size="sm" variant="ghost" icon="query_stats" className="mt-3" onClick={onCompare}>Full comparison</Button>
          </div>
        </Section>}
        <Section title="Cost to ability" aside="Lower is better value">
          <div className="rounded-panel border border-line bg-surface px-5 py-4">
            <p className="flex items-center gap-2"><span className="num text-xl font-semibold">{fmt(a.cost_to_ability_ratio, 2)}</span>
              <span className="text-base text-ink-2">BHD per point</span></p>
            {carFlag && <p className="mt-1 text-sm font-medium text-ink">{carFlag === "L" ? "Better value than most of the pool" : "Costlier than most of the pool"}</p>}
            <p className="num mt-1 text-sm text-ink-2">{bhd(a.salary_used)} ÷ {fmt(a.suitability_score)} points
              {a.salary_source === "market" ? " · salary estimated from the market" : ""}</p>
            <p className="num mt-1 text-sm text-ink-3">{car.band ? `Pool range ${fmt(car.band[0], 2)}–${fmt(car.band[1], 2)}, median ${fmt(car.median, 2)}` : "Too few applicants for a range"}</p>
          </div>
        </Section>
        {ev.strengths?.length > 0 && <Section title="Strengths"><ul className="flex flex-col gap-2">
          {ev.strengths.map((s) => <li key={s.title} className="text-base"><span className="font-medium">{s.title}.</span> <span className="text-ink-2">{s.detail}</span></li>)}</ul></Section>}
        {ev.gaps?.length > 0 && <Section title="Gaps"><ul className="flex flex-col gap-2">
          {ev.gaps.map((g) => <li key={g.skill} className="flex gap-2 text-base">{g.impact === "high" ? <Flag kind="critical" className="mt-0.5" /> : <span className="w-[18px] shrink-0" />}
            <span><span className="font-medium">{g.skill}.</span> <span className="text-ink-2">{g.detail}</span></span></li>)}</ul></Section>}
      </div>
    </div>
  );
}

function CvTab({ c }: { c: Candidate }) {
  const [edit, setEdit] = useState(false);
  const pd = c.parsed_data || {};
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="min-h-[560px] rounded-panel border border-line bg-surface p-4">
        {c.resume_filename ? <CvViewer source={{ kind: "candidate", id: c.candidate_id }} filename={c.resume_filename} />
          : <EmptyState icon="description" title="No CV file on record" />}
      </div>
      <div className="flex flex-col gap-8">
        <Section title="What the AI read" aside={c.registered ? "Applied with their own account" : c.verified ? "Checked by your team" : "Not checked yet"}>
          <div className="rounded-panel border border-line bg-surface">
            <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 px-5 py-4 text-base">
              <dt className="text-ink-3">Email</dt><dd className="break-all">{c.email || "—"}</dd>
              <dt className="text-ink-3">Phone</dt><dd>{c.phone || "—"}</dd>
              <dt className="text-ink-3">Location</dt><dd>{c.location || "—"}</dd>
              <dt className="text-ink-3">Experience</dt><dd className="num">{fmt(c.years_experience)} years</dd>
              <dt className="text-ink-3">Education</dt><dd>{c.education || EDU_LABEL[pd.highest_education_level || "none"]}</dd>
              <dt className="text-ink-3">Expected salary</dt><dd className="num">{bhd(c.expected_salary)}</dd>
            </dl>
            <div className="flex flex-wrap gap-1.5 border-t border-line px-5 py-3">
              {c.skills.map((s) => <span key={s.skill_name} className="rounded-[4px] bg-surface-2 px-2 py-0.5 text-sm">{s.skill_name} <span className="num text-ink-3">{fmt(s.proficiency_level, 0)}</span></span>)}
            </div>
          </div>
          {c.registered ? <p className="mt-3 text-sm text-ink-3">Only the candidate can change this profile, by uploading a new CV.</p>
            : <Button className="mt-3" icon="fact_check" onClick={() => setEdit(true)}>Check and correct</Button>}
        </Section>
        <EraseSection c={c} />
      </div>
      {!c.registered && <ProfileEditor c={c} open={edit} onClose={() => setEdit(false)} />}
    </div>
  );
}

function ProfileEditor({ c, open, onClose }: { c: Candidate; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [skills, setSkills] = useState<Skill[]>([]);
  const [newSkill, setNewSkill] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setSkills(c.skills.map((s) => ({ ...s })));
    setForm({ name: c.name, email: c.email || "", phone: c.phone || "", location: c.location || "", current_title: c.current_title || "",
      years_experience: c.years_experience ?? "", education: c.education || "", expected_salary: c.expected_salary ?? "",
      highest_education_level: c.parsed_data?.highest_education_level || "none" });
    setError("");
  }, [open, c]);
  async function save(reevaluate: boolean) {
    setBusy(reevaluate ? "re" : "save"); setError("");
    try {
      await api.put(`/candidates/${c.candidate_id}`, { ...form, skills, verified: true, reevaluate });
      toast(reevaluate ? "Profile checked. Open applications are being re-scored." : "Profile saved");
      await queryClient.invalidateQueries({ queryKey: keys.candidate(c.candidate_id) });
      if (reevaluate) queryClient.invalidateQueries({ queryKey: ["applicants"] });
      onClose();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  const f = (k: string, label: string, type = "text") => (
    <Field label={label}>{(id) => <Input id={id} type={type} value={form[k] ?? ""} onChange={(e) => setForm((x) => ({ ...x, [k]: e.target.value }))} />}</Field>);
  const add = () => { if (newSkill.trim()) { setSkills((s) => [...s, { skill_name: newSkill.trim(), proficiency_level: 60, source: "manual" }]); setNewSkill(""); } };
  return (
    <Panel open={open} onClose={onClose} width={640} title="Check and correct the profile"
      footer={<><Button onClick={() => save(false)} busy={busy === "save"} disabled={!!busy}>Save</Button>
        <Button variant="primary" onClick={() => save(true)} busy={busy === "re"} disabled={!!busy}>Save and re-score</Button></>}>
      <p className="mb-5 text-base text-ink-2">Fix anything the AI misread. Changes are recorded with your name and the time.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {f("name", "Full name")}{f("current_title", "Current title")}{f("email", "Email", "email")}{f("phone", "Phone")}
        {f("location", "Location")}{f("years_experience", "Experience (years)", "number")}
        <Field label="Highest education">{(id) => <Select id={id} value={form.highest_education_level ?? "none"} onChange={(e) => setForm((x) => ({ ...x, highest_education_level: e.target.value }))}>
          {EDU.map((e) => <option key={e} value={e}>{e === "none" ? "None found" : EDU_LABEL[e]}</option>)}</Select>}</Field>
        {f("education", "Education (detail)")}
        <div className="sm:col-span-2"><Field label="Expected salary (BHD a month)" hint="Leave empty to use the market median">{(id, d) =>
          <Input id={id} aria-describedby={d} type="number" value={form.expected_salary ?? ""} onChange={(e) => setForm((x) => ({ ...x, expected_salary: e.target.value }))} />}</Field></div>
      </div>
      <h3 className="mb-2 mt-6 text-sm font-medium text-ink-3">Skills and how strongly the CV shows them (0–100)</h3>
      <ul className="divide-y divide-line rounded-control border border-line">
        {skills.map((s, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_120px_40px_32px] items-center gap-3 px-3 py-1.5">
            <span className="truncate text-base" title={s.skill_name}>{s.skill_name}</span>
            <input type="range" min={0} max={100} value={s.proficiency_level} aria-label={`${s.skill_name} strength`} className="accent-[rgb(var(--accent))]"
              onChange={(e) => setSkills((xs) => xs.map((x, k) => (k === i ? { ...x, proficiency_level: Number(e.target.value), source: "manual" } : x)))} />
            <span className="num text-right text-sm">{s.proficiency_level}</span>
            <button type="button" aria-label={`Remove ${s.skill_name}`} className="text-ink-3 hover:text-critical" onClick={() => setSkills((xs) => xs.filter((_, k) => k !== i))}><Icon n="close" className="text-[16px]" /></button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2"><Input aria-label="New skill" placeholder="Add a skill" value={newSkill} onChange={(e) => setNewSkill(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /><Button onClick={add}>Add</Button></div>
      {error && <div className="mt-4"><FormAlert message={error} /></div>}
    </Panel>
  );
}

function EraseSection({ c }: { c: Candidate }) {
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [ask, setAsk] = useState(false);
  if (!can("manager")) return null;
  async function erase() {
    try {
      await api.delete(`/candidates/${c.candidate_id}`);
      toast(c.registered ? "Applications removed" : "Candidate data erased");
      queryClient.invalidateQueries({ queryKey: ["applicants"] }); nav("/leaderboard");
    } catch (e) { toast(errMsg(e), "err"); }
  }
  return (
    <Section title={c.registered ? "Remove from your company" : "Erase this candidate"}>
      <p className="text-base text-ink-2">{c.registered ? "Removes their applications to your company. Their LIRES account stays, because it is theirs. Finalized evaluations are kept."
        : "Deletes the CV file, the profile and every application and report (right to erasure). This can't be undone."}</p>
      <Button variant="danger" className="mt-3" onClick={() => setAsk(true)}>{c.registered ? "Remove our applications…" : "Erase data…"}</Button>
      <Dialog open={ask} onClose={() => setAsk(false)} title={c.registered ? `Remove ${c.name}'s applications?` : `Erase ${c.name}?`}
        footer={<><Button onClick={() => setAsk(false)}>Cancel</Button><Button variant="danger" onClick={erase}>{c.registered ? "Remove" : "Erase permanently"}</Button></>}>
        <p>{c.registered ? "Their account stays. Finalized evaluations are kept." : "This deletes everything about this person at your company and can't be undone."}</p>
      </Dialog>
    </Section>
  );
}

function Activity({ a, apps, current, onPick }: { a?: Application; apps: Application[]; current: number | null; onPick: (v: string) => void }) {
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <Section title="Stage history" aside={a?.job_title}>
        {!a ? <SkeletonText lines={4} /> : !a.events?.length ? <p className="text-base text-ink-2">No changes recorded yet.</p> : (
          <ol className="relative ml-1.5 border-l border-line">
            {[...a.events].reverse().map((e, i) => (
              <li key={i} className="relative pb-4 pl-5 last:pb-0">
                <span className="absolute -left-[5px] top-1.5 h-[9px] w-[9px] rounded-full border-2 border-surface bg-ink-3" />
                <span className="block text-base">{e.label}</span>
                <span className="num block text-sm text-ink-3">{dateTime(e.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
      <Section title="Applications at your company">
        <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
          {apps.map((x) => (
            <li key={x.application_id}>
              <button type="button" onClick={() => onPick(String(x.application_id))} aria-current={x.application_id === current || undefined}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto_56px] items-center gap-4 px-5 py-3 text-left hover:bg-surface-2 aria-[current]:bg-accent-soft">
                <span className="min-w-0"><span className="block truncate font-medium">{x.job_title}</span>
                  <span className="num block text-sm text-ink-3">{date(x.submitted_at)}</span></span>
                <StatusBadge status={x.status} />
                <span className="num text-right">{fmt(x.suitability_score)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
