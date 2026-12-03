import { Link, useNavigate } from "react-router-dom";
import { firstName } from "../../lib/format";
import { keys } from "../../api/keys";
import { useApi } from "../../api/query";
import type { CandidateProfile, Interview } from "../../api/types";
import { useAuth } from "../../lib/auth";
import { fullDateTime, MODE_LABEL } from "../../lib/ics";
import { Button, EmptyState, Icon, PageHeader, PageSkeleton, Section, StatusBadge, Truncate } from "../../ui";
import { ScoreCell } from "./ApplicationsPage";
import { useMyApplications } from "./shared";

type UpcomingIv = Interview & { job_title: string; company_name: string; application_id: number };

/** The candidate's home: the one thing to do next and the latest applications. Nothing else. */
export default function DashboardPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const apps = useMyApplications();
  const an = useApi<{ upcoming_interviews: UpcomingIv[] }>(keys.me.analytics(), "/me/analytics");
  const profile = useApi<{ profile: CandidateProfile }>(keys.me.profile(), "/me/profile");

  const first = firstName(user?.name) ?? "";
  if (apps.isPending || an.isPending) return <><PageHeader title={`Welcome, ${first}`} /><PageSkeleton variant="table" /></>;

  const items = apps.data?.items ?? [];
  const toConfirm = (an.data?.upcoming_interviews ?? []).find((iv) => iv.status === "scheduled");
  const completeness = profile.data?.profile.completeness ?? 100;
  const open = items.filter((a) => !["rejected", "withdrawn", "hired"].includes(a.status)).length;

  const next = toConfirm
    ? { icon: "event", text: <>Confirm your interview for <b>{toConfirm.job_title}</b>, {fullDateTime(toConfirm.scheduled_at)} ({MODE_LABEL[toConfirm.mode]})</>,
        action: "Confirm or reschedule", to: `/me/applications/${toConfirm.application_id}` }
    : completeness < 100
      ? { icon: "badge", text: <>Your profile is <span className="num">{completeness}%</span> complete. Companies see these details with your application.</>,
          action: "Complete profile", to: "/me/profile" }
      : null;

  return (
    <>
      <PageHeader title={`Welcome, ${first}`}
        summary={items.length ? `${open} application${open === 1 ? "" : "s"} in progress` : undefined} />
      {next && (
        <div className="mb-8 flex flex-wrap items-center gap-3 rounded-panel border border-accent/30 bg-accent-soft px-5 py-3.5">
          <Icon n={next.icon} className="text-[22px] text-accent" />
          <p className="min-w-[240px] flex-1 text-base text-ink">{next.text}</p>
          <Button variant="primary" onClick={() => nav(next.to)}>{next.action}</Button>
        </div>
      )}
      {items.length === 0 ? (
        <div className="rounded-panel border border-line bg-surface">
          <EmptyState icon="travel_explore" title="You haven't applied anywhere yet"
            hint="Your CV is only read by the AI when you apply. Browse open roles to get your first result."
            action={<Button variant="primary" onClick={() => nav("/me/jobs")}>Find jobs</Button>} />
        </div>
      ) : (
        <Section title="Latest applications" aside={<Link to="/me/applications" className="text-accent hover:underline">All applications</Link>}>
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
            {items.slice(0, 3).map((a) => (
              <li key={a.application_id}>
                <Link to={`/me/applications/${a.application_id}`} className="grid grid-cols-[minmax(0,1fr)_150px_240px] items-center gap-6 px-5 py-3.5 hover:bg-surface-2">
                  <div className="min-w-0"><Truncate text={a.job.title} className="font-medium" /><Truncate text={a.job.company_name ?? ""} className="text-sm text-ink-2" /></div>
                  <StatusBadge status={a.status} label={a.stage_label} />
                  <ScoreCell a={a} />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="mt-8 flex items-center gap-1.5 text-sm text-ink-3"><Icon n="info" className="text-[16px]" />
        AI scores are advisory. People at each company make the hiring decisions.</p>
    </>
  );
}
