import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, download } from "../api/client";
import { PageHeader } from "../components/Shell";
import { Avatar, Empty, Icon, Loading, Segmented } from "../components/ui";
import { useBatch } from "../lib/batch";
import { carTone, cls, dateTime, fmt, scoreTone, STATUS } from "../lib/format";

interface Row { report_id: number; application_id: number; candidate_name: string; candidate_initials: string; current_title: string; job_title: string;
  job_code: string; suitability_score: number; rank: number; cost_to_ability_ratio: number; verdict: string; tier: string; finalized: boolean;
  status: string; generated_at: string; content_hash: string }

export default function ReportsPage() {
  const { job } = useBatch();
  const nav = useNavigate();
  const [scope, setScope] = useState<"batch" | "all">("batch");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const p = new URLSearchParams();
    if (scope === "batch" && job) p.set("job_id", String(job.job_id));
    if (q) p.set("q", q);
    const t = setTimeout(() => api.get(`/reports?${p}`).then((r) => setRows(r.data.items)), 150);
    return () => clearTimeout(t);
  }, [job, scope, q]);

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">Evaluation reports · PDF and CSV export</span>}
        title="Evaluation Reports"
        chips={rows && <><span className="pill bg-surface-container-highest">{rows.length} reports</span>
          <span className="pill bg-secondary-container/20 text-secondary">{rows.filter((r) => r.finalized).length} finalized</span></>}
        actions={<div className="flex items-center gap-space-sm">
          <Segmented value={scope} onChange={setScope} options={[{ v: "batch", label: "Active batch" }, { v: "all", label: "All jobs" }]} />
          <div className="flex items-center h-9 px-space-sm rounded-lg bg-surface-container-high gap-1.5 w-56"><Icon n="search" className="text-outline text-base" />
            <input className="bg-transparent outline-none text-body-sm w-full" placeholder="Candidate name…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>} />

      <div className="bg-surface-container rounded-xl overflow-hidden">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty icon="description" title="No reports yet" hint="Reports are generated automatically when a resume finishes evaluation." /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr className="bg-surface-container-lowest">{["Report", "Candidate", "Requisition", "Suitability", "Cost/Ability", "Verdict", "Stage", "Generated", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody className="text-body-sm">
              {rows.map((r) => (
                <tr key={r.report_id} className="hover:bg-[#1E293B]/50 cursor-pointer h-[52px]" onClick={() => nav(`/reports/${r.report_id}`)}>
                  <td className="td text-label-md">{r.finalized ? <span className="text-secondary inline-flex items-center gap-1"><Icon n="lock" className="text-sm" />Final</span> : <span className="text-on-surface-variant">Draft</span>}</td>
                  <td className="td"><div className="flex items-center gap-space-sm"><Avatar text={r.candidate_initials} size="w-8 h-8" tone="bg-surface-variant text-on-surface" />
                    <div><div className="font-semibold text-on-surface">{r.candidate_name}</div><div className="text-on-surface-variant">{r.current_title}</div></div></div></td>
                  <td className="td"><div className="text-on-surface">{r.job_title}</div><div className="font-mono text-label-sm text-outline">{r.job_code} · rank #{r.rank}</div></td>
                  <td className={cls("td font-mono text-label-lg font-bold", scoreTone(r.suitability_score).text)}>{fmt(r.suitability_score)} <span className="text-label-sm text-outline">Tier {r.tier}</span></td>
                  <td className={cls("td font-mono text-label-md", carTone(r.cost_to_ability_ratio).text)}>{fmt(r.cost_to_ability_ratio, 2)} BHD/pt</td>
                  <td className="td"><span className={scoreTone(r.suitability_score).chip}>{r.verdict}</span></td>
                  <td className="td"><span className={STATUS[r.status]?.chip}>{STATUS[r.status]?.label}</span></td>
                  <td className="td font-mono text-label-sm text-outline">{dateTime(r.generated_at)}</td>
                  <td className="td" onClick={(e) => e.stopPropagation()}><div className="flex gap-1 justify-end">
                    <button className="btn-icon" title="PDF" onClick={() => download(`/reports/${r.report_id}/pdf`, "report.pdf")}><Icon n="picture_as_pdf" className="text-base" /></button>
                    <button className="btn-icon" title="CSV" onClick={() => download(`/reports/${r.report_id}/csv`, "report.csv")}><Icon n="table_view" className="text-base" /></button></div></td>
                </tr>
              ))}
            </tbody></table></div>
        )}
      </div>
    </div>
  );
}
