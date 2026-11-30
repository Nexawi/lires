import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { CandidateApplication } from "../../api/types";
import { StageTimeline } from "../../components/StageTimeline";
import { Empty, Icon, Loading, ScoreText } from "../../components/ui";
import { date } from "../../lib/format";

export function usePolledApplications() {
  const [items, setItems] = useState<CandidateApplication[] | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => api.get("/me/applications").then((r) => {
      if (!alive) return;
      setItems(r.data.items);
      // keep polling while the AI is still screening something
      if (r.data.items.some((a: CandidateApplication) => a.status === "received" || a.status === "processing")) timer = setTimeout(tick, 5000);
    }).catch(() => { if (alive) timer = setTimeout(tick, 10000); });
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  return items;
}

export default function ApplicationsPage() {
  const items = usePolledApplications();
  if (!items) return <Loading />;
  return (
    <div className="flex flex-col gap-space-md">
      <div><span className="label">Tracking</span><h1 className="text-headline-lg">My applications</h1></div>
      {items.length === 0 ? (
        <div className="card"><Empty icon="assignment" title="No applications yet" action={<Link to="/me/jobs" className="btn-primary mt-space-sm">Browse jobs</Link>} /></div>
      ) : items.map((a) => (
        <Link key={a.application_id} to={`/me/applications/${a.application_id}`} className="card hover:bg-surface-container flex flex-col gap-space-md transition-colors">
          <div className="flex items-start justify-between gap-space-sm flex-wrap">
            <div>
              <h2 className="text-headline-sm">{a.job.title}</h2>
              <p className="text-body-sm text-on-surface-variant">{a.job.company_name} · applied {date(a.submitted_at)}</p>
            </div>
            <div className="flex items-center gap-space-md">
              {a.active_interview && <span className="chip-indigo"><Icon n="event" className="text-sm" />Interview</span>}
              <div className="text-right"><span className="label block">AI score</span>
                {a.score === null ? <span className="font-mono text-label-md text-outline">{a.status === "processing" || a.status === "received" ? "screening…" : "—"}</span> : <ScoreText v={a.score} className="text-headline-sm" />}</div>
            </div>
          </div>
          <StageTimeline app={a} />
        </Link>
      ))}
    </div>
  );
}
