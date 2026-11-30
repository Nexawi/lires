import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import type { Interview } from "../../api/types";
import { Empty, Icon, Kpi, Loading, SectionTitle } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { fmt, scoreTone } from "../../lib/format";
import { fullDateTime, IV_STATUS, MODE_LABEL } from "../../lib/ics";

interface Analytics {
  completeness: number; by_stage: Record<string, number>; avg_score: number | null;
  scores: { application_id: number; job_title: string; company_name: string; score: number; tier?: string }[];
  top_gaps: { skill: string; count: number }[];
  skills_vs_market: { skill: string; you: number | null; market: number | null; prevalence: number | null }[];
  upcoming_interviews: (Interview & { job_title: string; company_name: string; application_id: number })[];
}

const axis = { stroke: "#64748B", fontSize: 11, fontFamily: "JetBrains Mono Variable" };

export default function DashboardPage() {
  const { user } = useAuth();
  const [d, setD] = useState<Analytics | null>(null);
  useEffect(() => { api.get("/me/analytics").then((r) => setD(r.data)); }, []);
  if (!d) return <Loading />;
  const total = Object.values(d.by_stage).reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-space-lg">
      <div>
        <span className="label">Your dashboard</span>
        <h1 className="text-headline-lg">Welcome, {user?.name?.split(" ")[0]}</h1>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <Kpi label="Profile completeness" icon="badge" value={d.completeness} unit="%" bar={d.completeness} barTone="bg-secondary"
          foot={d.completeness < 100 ? <Link to="/me/profile" className="text-primary">Complete your profile →</Link> : "All set"} />
        <Kpi label="Applications" icon="assignment" value={total} foot={<Link to="/me/jobs" className="text-primary">Find more jobs →</Link>} />
        <Kpi label="Average AI score" icon="analytics" tone="text-secondary" value={fmt(d.avg_score)} unit="/ 100" bar={d.avg_score || 0}
          foot="Across your evaluated applications" />
        <Kpi label="Upcoming interviews" icon="event" tone="text-tertiary" value={d.upcoming_interviews.length} foot="Confirm them on the application page" />
      </div>

      {total === 0 ? (
        <div className="card"><Empty icon="travel_explore" title="You haven't applied anywhere yet"
          hint="Your CV is only analysed by AI when you apply. Browse open roles to get your first score."
          action={<Link to="/me/jobs" className="btn-primary mt-space-sm">Browse jobs</Link>} /></div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-space-md">
          <div className="card lg:col-span-2 flex flex-col gap-space-md">
            <SectionTitle icon="bar_chart" title="Your score per application" sub="How well your CV matched each job's criteria (0–100)" />
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={d.scores.map((s) => ({ ...s, name: `${s.job_title} · ${s.company_name}` }))} margin={{ left: -20, right: 8 }}>
                  <CartesianGrid stroke="#1E293B" vertical={false} />
                  <XAxis dataKey="job_title" {...axis} interval={0} tickLine={false} />
                  <YAxis domain={[0, 100]} {...axis} tickLine={false} />
                  <Tooltip contentStyle={{ background: "#1F2937", border: "none", borderRadius: 8 }} labelFormatter={(_, p) => p?.[0]?.payload?.name} />
                  <Bar dataKey="score" radius={[6, 6, 0, 0]} name="Score">
                    {d.scores.map((s) => <Cell key={s.application_id} fill={{ "text-secondary": "#4EDEA3", "text-primary": "#A5B4FC", "text-tertiary": "#FBBF24", "text-error": "#F87171" }[scoreTone(s.score).text] || "#A5B4FC"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="donut_small" title="Where your applications are" />
            <ul className="flex flex-col gap-space-xs">
              {Object.entries(d.by_stage).map(([k, v]) => (
                <li key={k} className="flex items-center gap-space-sm">
                  <span className="flex-1 text-body-sm">{k}</span>
                  <div className="w-24 bar-track"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(100 * v) / total}%` }} /></div>
                  <span className="font-mono text-label-md w-6 text-right">{v}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card flex flex-col gap-space-md">
            <SectionTitle icon="trending_down" tone="text-tertiary" title="Most frequent gaps" sub="Skills the AI found missing across your applications" />
            {d.top_gaps.length === 0 ? <p className="text-body-sm text-on-surface-variant">No gaps found yet.</p> : (
              <ul className="flex flex-col gap-1">{d.top_gaps.map((g) => (
                <li key={g.skill} className="flex justify-between text-body-sm"><span>{g.skill}</span><span className="chip-amber">{g.count}×</span></li>))}</ul>
            )}
          </div>
          <div className="card lg:col-span-2 flex flex-col gap-space-md">
            <SectionTitle icon="query_stats" tone="text-secondary" title="Your skills vs the market" sub="Proficiency read from your CV compared with the market average for the roles you applied to" />
            {d.skills_vs_market.length === 0 ? <p className="text-body-sm text-on-surface-variant">Apply to a job to see this comparison.</p> : (
              <div className="flex flex-col gap-space-sm">
                {d.skills_vs_market.map((s) => (
                  <div key={s.skill} className="grid grid-cols-[140px_1fr_80px] items-center gap-space-sm">
                    <span className="text-body-sm truncate">{s.skill}</span>
                    <div className="relative h-2 rounded-full bg-surface-container-highest">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-secondary" style={{ width: `${s.you || 0}%` }} />
                      {s.market != null && <div className="absolute -top-1 w-0.5 h-4 bg-tertiary" style={{ left: `${s.market}%` }} title="Market average" />}
                    </div>
                    <span className="font-mono text-label-md text-right">{fmt(s.you, 0)} / {fmt(s.market, 0)}</span>
                  </div>
                ))}
                <p className="font-mono text-label-sm text-outline">Green bar = you · amber mark = market average</p>
              </div>
            )}
          </div>
        </div>
      )}

      {d.upcoming_interviews.length > 0 && (
        <div className="card flex flex-col gap-space-sm">
          <SectionTitle icon="event" tone="text-tertiary" title="Upcoming interviews" />
          {d.upcoming_interviews.map((iv) => (
            <Link key={iv.interview_id} to={`/me/applications/${iv.application_id}`} className="card-tight hover:bg-surface-container-high flex items-center justify-between gap-space-sm flex-wrap">
              <span><b>{iv.job_title}</b> · {iv.company_name}<br /><span className="text-body-sm text-on-surface-variant">{fullDateTime(iv.scheduled_at)} · {MODE_LABEL[iv.mode]}</span></span>
              <span className={IV_STATUS[iv.status].chip}>{IV_STATUS[iv.status].label}</span>
            </Link>
          ))}
        </div>
      )}
      <p className="font-mono text-label-sm text-outline flex items-center gap-1"><Icon n="info" className="text-sm" />
        AI scores are advisory. Hiring decisions are always made by people at each company.</p>
    </div>
  );
}
