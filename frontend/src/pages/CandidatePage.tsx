import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, download, errMsg } from "../api/client";
import type { Candidate, Skill } from "../api/types";
import { PageHeader } from "../components/Shell";
import { ErrorBox, Icon, Loading, ScoreText, SectionTitle, Segmented, Spinner, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { bhd, cls, dateTime, EDU, EDU_LABEL, fmt, STATUS } from "../lib/format";

export default function CandidatePage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [c, setC] = useState<Candidate | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [skills, setSkills] = useState<Skill[]>([]);
  const [newSkill, setNewSkill] = useState("");
  const [view, setView] = useState<"text" | "json">("text");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = () => api.get(`/candidates/${id}`).then((r) => {
    const x: Candidate = r.data.candidate;
    setC(x); setSkills(x.skills.map((s) => ({ ...s })));
    setForm({ name: x.name, email: x.email || "", phone: x.phone || "", location: x.location || "", current_title: x.current_title || "",
      years_experience: x.years_experience ?? "", education: x.education || "", expected_salary: x.expected_salary ?? "",
      highest_education_level: x.parsed_data?.highest_education_level || "none" });
  }).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const highlighted = useMemo(() => {
    if (!c?.resume_text) return null;
    const names = c.skills.map((s) => s.skill_name).filter((n) => n.length > 2).map((n) => n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
    if (!names.length) return c.resume_text;
    const re = new RegExp(`(${names.join("|")})`, "gi");
    return c.resume_text.split(re).map((part, i) => i % 2 ? <mark key={i} className="bg-primary-container/30 text-primary rounded px-0.5">{part}</mark> : part);
  }, [c]);

  if (error) return <div className="p-gutter"><ErrorBox msg={error} /></div>;
  if (!c) return <Loading label="Loading parsed profile…" />;

  async function save(reevaluate: boolean, verified = true) {
    setBusy(reevaluate ? "re" : "save");
    try {
      await api.put(`/candidates/${id}`, { ...form, skills, verified, reevaluate });
      toast(reevaluate ? "Profile verified — re-evaluation queued for open applications" : "Profile saved");
      await load();
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }
  async function erase() {
    const msg = c!.registered
      ? `Remove ${c!.name}'s applications to your company? Their LIRES account stays (it's theirs). Finalized evaluations are kept.`
      : `Permanently erase ${c!.name}? This deletes the resume file, parsed profile, all applications and reports (PDPL right to erasure). This cannot be undone.`;
    if (!confirm(msg)) return;
    try { await api.delete(`/candidates/${id}`); toast(c!.registered ? "Applications removed" : "Candidate data erased"); nav("/leaderboard"); } catch (e) { toast(errMsg(e), "err"); }
  }
  const f = (k: string) => ({ disabled: !!c.registered, value: form[k] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((x) => ({ ...x, [k]: e.target.value })) });
  const pd = c.parsed_data || {};

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader
        eyebrow={<><button className="hover:text-primary" onClick={() => nav(-1)}>← Back</button><span>/</span><span>Candidate #{c.candidate_id}</span>
          <span className="chip-neutral">Parsed by {pd._engine || "LLM"}</span>
          {c.registered ? <span className="chip-indigo"><Icon n="person" className="text-xs" />LIRES account · managed by the candidate</span>
            : c.verified ? <span className="chip-emerald"><Icon n="verified" className="text-xs" />HR verified</span> : <span className="chip-amber">Awaiting HR verification</span>}</>}
        title={c.registered ? `${c.name} — Candidate Profile` : `${c.name} — Parsed Profile Verification`}
        actions={<>
          <button className="btn-secondary" onClick={() => download(`/candidates/${id}/resume`, c.resume_filename || "resume")}><Icon n="attach_file" />{c.resume_filename}</button>
          {can("manager") && <button className="btn-outline hover:text-error" onClick={erase}><Icon n="delete_forever" />{c.registered ? "Remove our applications" : "Erase data"}</button>}
          {!c.registered && <>
          <button className="btn-secondary" onClick={() => save(false)} disabled={!!busy}>{busy === "save" ? <Spinner /> : <Icon n="save" />}Save & verify</button>
          <button className="btn-primary" onClick={() => save(true)} disabled={!!busy}>{busy === "re" ? <Spinner className="text-white" /> : <Icon n="sync" />}Verify & re-evaluate</button>
          </>}
        </>} />
      {c.registered && <div className="card-tight text-body-sm text-on-surface-variant flex items-center gap-space-sm"><Icon n="info" className="text-primary" />
        This person applied through LIRES with their own account. Their profile is read from their CV and only they can change it (by uploading a new CV). Edits below are disabled.</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
        <div className="xl:col-span-5 card flex flex-col gap-space-md xl:sticky xl:top-[148px]">
          <SectionTitle icon="article" title="Source document" sub="Extracted text — skills detected by the parser are highlighted."
            right={<Segmented value={view} onChange={setView} options={[{ v: "text", label: "Text" }, { v: "json", label: "LLM JSON" }]} />} />
          <div className="bg-surface-container-lowest rounded-lg p-space-md max-h-[64vh] overflow-y-auto">
            {view === "text" ? <pre className="whitespace-pre-wrap font-body text-body-sm text-on-surface-variant leading-relaxed">{highlighted || "No text extracted."}</pre>
              : <pre className="whitespace-pre-wrap font-mono text-label-sm text-on-surface-variant">{JSON.stringify(pd, null, 2)}</pre>}
          </div>
        </div>

        <div className="xl:col-span-7 flex flex-col gap-space-lg">
          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="badge" title="Structured profile" sub="Correct anything the model misread. Edits are audited with your name and a timestamp." />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
              <L label="Full name"><input className="input" {...f("name")} /></L>
              <L label="Current title"><input className="input" {...f("current_title")} /></L>
              <L label="Email"><input className="input" {...f("email")} /></L>
              <L label="Phone"><input className="input" {...f("phone")} /></L>
              <L label="Location"><input className="input" {...f("location")} /></L>
              <L label="Total experience (years)"><input className="input font-mono" type="number" step={0.5} {...f("years_experience")} /></L>
              <L label="Highest education level"><select className="select" {...f("highest_education_level")}>{EDU.map((e) => <option key={e} value={e}>{EDU_LABEL[e] === "Any" ? "None detected" : EDU_LABEL[e]}</option>)}</select></L>
              <L label="Education (detail)"><input className="input" {...f("education")} /></L>
              <L label="Expected monthly salary (BHD) — blank uses market P50"><input className="input font-mono" type="number" {...f("expected_salary")} /></L>
              <L label="Consent"><div className="h-[38px] flex items-center font-mono text-label-md">{c.consent ? <span className="text-secondary">PDPL consent recorded</span> : <span className="text-error">No consent</span>}</div></L>
            </div>
          </div>

          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="psychology" tone="text-secondary" title={`Extracted skills (${skills.length})`} sub="Proficiency is the model's 0–100 evidence-depth estimate. Manual edits are stored with source = manual."
              right={<div className="flex items-center gap-1"><input className="input h-8 w-48" placeholder="Add skill…" value={newSkill} onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && newSkill.trim()) { setSkills((s) => [...s, { skill_name: newSkill.trim(), proficiency_level: 60, source: "manual" }]); setNewSkill(""); } }} />
                <button className="btn-icon" onClick={() => { if (newSkill.trim()) { setSkills((s) => [...s, { skill_name: newSkill.trim(), proficiency_level: 60, source: "manual" }]); setNewSkill(""); } }}><Icon n="add" className="text-base" /></button></div>} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
              {skills.map((s, i) => (
                <div key={i} className="flex items-center gap-space-sm p-space-sm rounded-lg bg-surface-container">
                  <span className="text-body-sm text-on-surface w-36 truncate" title={s.skill_name}>{s.skill_name}</span>
                  <input type="range" min={0} max={100} value={s.proficiency_level} className="flex-1"
                    onChange={(e) => setSkills((xs) => xs.map((x, k) => k === i ? { ...x, proficiency_level: Number(e.target.value), source: "manual" } : x))} />
                  <span className={cls("font-mono text-label-md w-8 text-right", s.proficiency_level >= 80 ? "text-secondary" : s.proficiency_level >= 60 ? "text-primary" : "text-tertiary")}>{fmt(s.proficiency_level, 0)}</span>
                  <span className={cls("chip", s.source === "manual" ? "chip-amber" : "chip-neutral")}>{s.source}</span>
                  <button onClick={() => setSkills((xs) => xs.filter((_, k) => k !== i))}><Icon n="close" className="text-sm text-outline hover:text-error" /></button>
                </div>
              ))}
            </div>
          </div>

          {(pd.experience?.length > 0 || pd.certifications?.length > 0) && (
            <div className="card flex flex-col gap-space-md">
              <SectionTitle icon="work_history" title="Experience & credentials" />
              {(pd.experience || []).map((e: any, i: number) => (
                <div key={i} className="p-space-sm rounded-lg bg-surface-container-low">
                  <div className="flex justify-between"><span className="text-headline-sm">{e.title}</span><span className="font-mono text-label-sm text-outline">{e.period}</span></div>
                  <div className="font-mono text-label-sm text-primary">{e.company}</div>
                  <ul className="list-disc ml-5 mt-1 text-body-sm text-on-surface-variant">{(e.highlights || []).map((h: string, k: number) => <li key={k}>{h}</li>)}</ul>
                </div>
              ))}
              {pd.certifications?.length > 0 && <div className="flex flex-wrap gap-1">{pd.certifications.map((x: string) => <span key={x} className="chip-indigo">{x}</span>)}</div>}
              {pd.languages?.length > 0 && <div className="font-mono text-label-sm text-on-surface-variant">Languages: {pd.languages.join(", ")}</div>}
            </div>
          )}

          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="assignment" title="Applications" sub="The same person across batches powers organisational benchmarking (FR-07)." />
            {(c.applications || []).map((a) => (
              <div key={a.application_id} className="flex items-center justify-between p-space-sm rounded-lg bg-surface-container hover:bg-surface-container-high">
                <div><div className="text-body-md font-semibold">{a.job_title} <span className="chip-neutral ml-1">{a.job_code}</span></div>
                  <div className="font-mono text-label-sm text-outline">Tracking {a.tracking_code} · {dateTime(a.submitted_at)} · rank #{a.rank ?? "—"} · {bhd(a.salary_used)}</div></div>
                <div className="flex items-center gap-space-sm">
                  <span className={STATUS[a.status]?.chip || "chip-neutral"}>{STATUS[a.status]?.label}</span>
                  <ScoreText v={a.suitability_score} />
                  {a.report_id && <button className="btn-icon" onClick={() => nav(`/reports/${a.report_id}`)} title="Report"><Icon n="description" className="text-base" /></button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const L = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="flex flex-col gap-1"><span className="label">{label}</span>{children}</label>;
