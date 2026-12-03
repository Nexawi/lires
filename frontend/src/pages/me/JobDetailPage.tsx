import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { errMsg } from "../../api/client";
import { keys } from "../../api/keys";
import { useApi, useApiMutation } from "../../api/query";
import type { BoardJob, CandidateProfile } from "../../api/types";
import { useAuth } from "../../lib/auth";
import { bhd, EDU_LABEL } from "../../lib/format";
import { Button, EmptyState, Field, FormAlert, Icon, Input, PageHeader, PageSkeleton, Section, useToast } from "../../ui";

export default function JobDetailPage() {
  const { jobId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const jobs = useApi<{ jobs: BoardJob[] }>(keys.me.jobs(), "/me/jobs");
  const prof = useApi<{ profile: CandidateProfile }>(keys.me.profile(), "/me/profile");
  const [salary, setSalary] = useState("");
  const [error, setError] = useState("");
  const apply = useApiMutation<{ job_id: number; expected_salary?: number }, { application: { application_id: number } }>(
    "post", "/me/applications", [keys.me.applications(), keys.me.jobs(), keys.me.analytics()]);
  useEffect(() => { const s = prof.data?.profile.expected_salary; if (s) setSalary(String(s)); }, [prof.data]);

  if (jobs.isPending || prof.isPending) return <PageSkeleton variant="detail" />;
  const job = jobs.data?.jobs.find((j) => String(j.job_id) === jobId);
  if (!job) return <EmptyState icon="work_off" title="This job is no longer open" action={<Link className="text-accent hover:underline" to="/me/jobs">See open jobs</Link>} />;
  const profile = prof.data!.profile;
  const blocker = !user?.email_verified ? "Verify your email before applying (see the notice above)."
    : !profile.cv.version ? "Upload your CV on your profile first." : null;

  async function applyNow() {
    setError("");
    try {
      const r = await apply.mutateAsync({ job_id: job!.job_id, expected_salary: salary ? Number(salary) : undefined });
      toast("Application sent. The AI is reading your CV now.");
      nav(`/me/applications/${r.application.application_id}`);
    } catch (e) { setError(errMsg(e)); }
  }

  const facts = [job.location || job.company_location, job.employment_type,
    job.min_experience ? `${job.min_experience}+ years` : "Any experience", EDU_LABEL[job.education_level || "none"]].filter(Boolean).join(" · ");
  return (
    <>
      <Link to="/me/jobs" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent"><Icon n="arrow_back" className="text-[16px]" />Find jobs</Link>
      <PageHeader title={job.title} summary={`${job.company_name} · ${facts}`} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-8">
          <Section title="About the role"><p className="max-w-[70ch] whitespace-pre-line text-base">{job.description || "—"}</p></Section>
          <Section title="Requirements"><p className="max-w-[70ch] whitespace-pre-line text-base">{job.requirements || "—"}</p></Section>
          <Section title="Key skills"><div className="flex flex-wrap gap-1.5">{job.key_skills.map((s) => <span key={s} className="rounded-[4px] bg-surface-2 px-2 py-0.5 text-sm">{s}</span>)}</div></Section>
        </div>
        <aside className="self-start rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-7">
          <h2 className="text-md font-semibold">Apply with your LIRES profile</h2>
          {(job.salary_min || job.salary_max) && <p className="num mt-1 text-sm text-ink-2">Salary range {bhd(job.salary_min)} – {bhd(job.salary_max)}</p>}
          {job.applied ? (
            <Button variant="primary" className="mt-4 w-full" icon="visibility" onClick={() => nav(`/me/applications/${job.application_id}`)}>View my application</Button>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              <p className="text-base text-ink-2">Your current CV ({profile.cv.filename || "none"}) is scored by the AI against this job's criteria. {job.company_name} then reviews it.</p>
              <Field label="Expected monthly salary (BHD)" hint="Optional">{(id, d) => <Input id={id} aria-describedby={d} type="number" min={150} max={20000} value={salary} onChange={(e) => setSalary(e.target.value)} />}</Field>
              {blocker && <FormAlert message={blocker} />}
              {error && <FormAlert message={error} />}
              <Button variant="primary" className="h-10" busy={apply.isPending} disabled={!!blocker} onClick={applyNow}>{job.application_id ? "Apply again" : "Apply now"}</Button>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
