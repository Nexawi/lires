import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg } from "../api/client";
import { ErrorBox, Icon, Spinner } from "../components/ui";
import { cls, date, EDU_LABEL } from "../lib/format";

interface PublicJob { job_id: number; code: string; title: string; department: string; location: string; employment_type: string;
  description: string; requirements: string; min_experience: number; education_level: string; key_skills: string[]; posted: string }

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="h-16 px-gutter flex items-center justify-between bg-surface-container-lowest/90 border-b border-white/5">
        <Link to="/careers" className="flex items-center gap-space-sm"><img src="/favicon.svg" className="h-8 w-8" alt="" />
          <div><div className="text-headline-sm font-bold uppercase">LIRES Careers</div><div className="font-mono text-label-sm text-primary uppercase tracking-wider">Applicant portal</div></div></Link>
        <nav className="flex items-center gap-space-md font-mono text-label-md">
          <Link to="/careers" className="hover:text-primary">Open roles</Link>
          <Link to="/careers/status" className="hover:text-primary">Track application</Link>
          <Link to="/login" className="btn-outline h-8">Staff sign-in</Link>
        </nav>
      </header>
      {children}
    </div>
  );
}

export default function ApplyPage() {
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [sel, setSel] = useState<PublicJob | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", expected_salary: "", consent: false });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ tracking_code: string; job_title: string; email: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { api.get("/public/jobs").then((r) => { setJobs(r.data.jobs); setSel(r.data.jobs[0] || null); }); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!sel || !file) return;
    setBusy(true); setError("");
    const fd = new FormData();
    fd.append("job_id", String(sel.job_id));
    Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
    fd.append("file", file);
    try { const r = await api.post("/public/apply", fd); setDone(r.data); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <PublicShell>
      <div className="max-w-7xl mx-auto px-gutter py-space-xl grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        <div className="lg:col-span-5 flex flex-col gap-space-md">
          <div><span className="label">Open positions</span><h1 className="text-headline-xl mt-1">Build what's next with us.</h1>
            <p className="text-body-md text-on-surface-variant mt-space-xs">Every application is screened against the same published criteria. AI screening is advisory — a human recruiter reviews every shortlist.</p></div>
          {jobs.map((j) => (
            <button key={j.job_id} onClick={() => { setSel(j); setDone(null); }}
              className={cls("text-left p-space-md rounded-2xl border transition-colors", sel?.job_id === j.job_id ? "border-primary-container bg-primary-container/10" : "border-white/[0.08] bg-[#111827] hover:bg-surface-container")}>
              <div className="flex items-center justify-between"><span className="text-headline-sm">{j.title}</span><span className="chip-neutral">{j.employment_type}</span></div>
              <div className="font-mono text-label-sm text-on-surface-variant mt-1">{j.department} · {j.location} · posted {date(j.posted)}</div>
              <div className="flex flex-wrap gap-1 mt-space-sm">{j.key_skills.slice(0, 6).map((s) => <span key={s} className="chip-indigo">{s}</span>)}</div>
            </button>
          ))}
          {!jobs.length && <p className="text-body-sm text-on-surface-variant">No open positions right now.</p>}
        </div>

        <div className="lg:col-span-7">
          {sel && (done ? (
            <div className="card flex flex-col items-center text-center gap-space-md py-space-xl">
              <div className="w-16 h-16 rounded-2xl bg-secondary-container/20 flex items-center justify-center"><Icon n="task_alt" className="text-4xl text-secondary" /></div>
              <h2 className="text-headline-lg">Application received</h2>
              <p className="text-body-md text-on-surface-variant max-w-md">Thank you for applying for <b className="text-on-surface">{done.job_title}</b>. Keep your tracking code to follow your application.</p>
              <div className="font-mono text-headline-lg text-primary bg-surface-container-lowest px-space-lg py-space-sm rounded-xl tracking-widest">{done.tracking_code}</div>
              <Link to={`/careers/status?code=${done.tracking_code}&email=${encodeURIComponent(done.email)}`} className="btn-primary"><Icon n="track_changes" />Track status</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="card flex flex-col gap-space-md">
              <div><span className="chip-indigo">{sel.code}</span><h2 className="text-headline-lg mt-space-xs">{sel.title}</h2>
                <p className="text-body-md text-on-surface-variant mt-space-xs">{sel.description}</p></div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm font-mono text-label-sm">
                <div className="card-tight"><div className="text-outline">EXPERIENCE</div><div>{sel.min_experience}+ years</div></div>
                <div className="card-tight"><div className="text-outline">EDUCATION</div><div>{EDU_LABEL[sel.education_level]} or higher</div></div>
                <div className="card-tight"><div className="text-outline">LOCATION</div><div>{sel.location}</div></div>
              </div>
              {sel.requirements && <div className="text-body-sm text-on-surface-variant"><span className="label">Requirements</span><p className="mt-1">{sel.requirements}</p></div>}
              <div className="h-px bg-white/5" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                <label className="flex flex-col gap-1"><span className="label">Full name *</span><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label className="flex flex-col gap-1"><span className="label">Email *</span><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
                <label className="flex flex-col gap-1"><span className="label">Phone</span><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+973 …" /></label>
                <label className="flex flex-col gap-1"><span className="label">Expected monthly salary (BHD)</span><input className="input font-mono" type="number" value={form.expected_salary} onChange={(e) => setForm({ ...form, expected_salary: e.target.value })} /></label>
              </div>
              <div onClick={() => input.current?.click()} className={cls("rounded-xl border-2 border-dashed p-space-lg flex items-center gap-space-md cursor-pointer",
                file ? "border-secondary/40 bg-secondary/5" : "border-white/10 hover:bg-surface-container")}>
                <Icon n={file ? "description" : "upload_file"} className={cls("text-3xl", file ? "text-secondary" : "text-primary")} />
                <div><div className="text-body-md">{file ? file.name : "Attach your resume *"}</div><div className="font-mono text-label-sm text-outline">PDF or DOCX · max 10 MB · text-based (not scanned)</div></div>
                <input ref={input} type="file" hidden accept=".pdf,.docx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </div>
              <label className="flex items-start gap-space-sm text-body-sm text-on-surface-variant">
                <input type="checkbox" className="w-4 h-4 mt-0.5 accent-primary-container" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
                I consent to my personal data being processed for this recruitment, including AI-assisted screening, in line with Bahrain's PDPL. I can request deletion at any time.</label>
              {error && <ErrorBox msg={error} />}
              <button className="btn-primary h-11" disabled={busy || !file || !form.consent}>{busy ? <Spinner className="text-white" /> : <Icon n="send" />}Submit application</button>
            </form>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
