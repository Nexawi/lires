import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errMsg } from "../../api/client";
import type { BoardJob, CandidateProfile } from "../../api/types";
import { ErrorBox, Icon, Loading, Spinner, useToast } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { bhd, EDU_LABEL } from "../../lib/format";

export default function JobDetailPage() {
  const { jobId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [job, setJob] = useState<BoardJob | null | undefined>(undefined);
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [salary, setSalary] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/me/jobs").then((r) => setJob(r.data.jobs.find((j: BoardJob) => String(j.job_id) === jobId) || null));
    api.get("/me/profile").then((r) => { setProfile(r.data.profile); setSalary(r.data.profile.expected_salary ? String(r.data.profile.expected_salary) : ""); });
  }, [jobId]);

  if (job === undefined || !profile) return <Loading />;
  if (job === null) return <ErrorBox msg="This job is no longer open." />;

  const blocker = !user?.email_verified ? "Verify your email before applying (see the banner above)."
    : !profile.cv.version ? "Upload your CV on your profile first." : null;

  async function applyNow() {
    setBusy(true); setError("");
    try {
      const r = await api.post("/me/applications", { job_id: job!.job_id, expected_salary: salary ? Number(salary) : undefined });
      toast("Application sent — AI screening has started");
      nav(`/me/applications/${r.data.application.application_id}`);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="grid lg:grid-cols-3 gap-space-md">
      <div className="lg:col-span-2 card flex flex-col gap-space-md">
        <Link to="/me/jobs" className="btn-ghost self-start"><Icon n="arrow_back" className="text-sm" />All jobs</Link>
        <div>
          <span className="label">{job.company_name} · {job.code}</span>
          <h1 className="text-headline-lg">{job.title}</h1>
          <p className="font-mono text-label-md text-on-surface-variant mt-1">
            {job.location || job.company_location} · {job.employment_type} · {job.min_experience ? `${job.min_experience}+ years` : "Any experience"} · {EDU_LABEL[job.education_level || "none"]}
          </p>
        </div>
        <section><h2 className="label mb-1">About the role</h2><p className="text-body-md whitespace-pre-line">{job.description || "—"}</p></section>
        <section><h2 className="label mb-1">Requirements</h2><p className="text-body-md whitespace-pre-line">{job.requirements || "—"}</p></section>
        <div className="flex flex-wrap gap-1">{job.key_skills.map((s) => <span key={s} className="chip-indigo">{s}</span>)}</div>
      </div>
      <div className="card flex flex-col gap-space-sm self-start">
        <h2 className="text-headline-sm">Apply with your LIRES profile</h2>
        {(job.salary_min || job.salary_max) && <p className="font-mono text-label-md text-on-surface-variant">Salary range: {bhd(job.salary_min)} – {bhd(job.salary_max)}</p>}
        {job.applied ? (
          <Link className="btn-emerald" to={`/me/applications/${job.application_id}`}><Icon n="visibility" />View my application</Link>
        ) : (
          <>
            <p className="text-body-sm text-on-surface-variant">We'll send your current CV ({profile.cv.filename || "none"}) to the AI, which scores it against this job's criteria. {job.company_name} then reviews it.</p>
            <label className="flex flex-col gap-1"><span className="label">Expected monthly salary (BHD, optional)</span>
              <input className="input" type="number" min={150} max={20000} value={salary} onChange={(e) => setSalary(e.target.value)} /></label>
            {blocker && <ErrorBox msg={blocker} />}
            {error && <ErrorBox msg={error} />}
            <button className="btn-primary h-11" onClick={applyNow} disabled={busy || !!blocker}>
              {busy ? <Spinner className="text-white" /> : <Icon n="send" />}{job.application_id ? "Apply again" : "Apply now"}</button>
          </>
        )}
      </div>
    </div>
  );
}
