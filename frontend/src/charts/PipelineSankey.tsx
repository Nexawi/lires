import { ResponsiveContainer, Sankey, Tooltip } from "recharts";
import type { toSankey } from "./transforms";

type Graph = ReturnType<typeof toSankey>;
const GOOD = new Set(["Scored", "At or above the pass mark", "Shortlisted", "Interview", "Hired"]);
const BAD = new Set(["Couldn't be read", "Not selected", "Below the pass mark", "Withdrawn", "Withdrawn before scoring"]);
const fill = (name: string) => (GOOD.has(name) ? "rgb(var(--accent))" : BAD.has(name) ? "rgb(var(--ink-3))" : "rgb(var(--median))");

/** The pipeline as flows: how many applications moved from each stage to the next, and where the rest stopped. */
export function PipelineSankey({ graph }: { graph: Graph }) {
  const total = graph.nodes[0]?.value ?? 0;
  // stages nothing flows out of sit in the last column: their labels go to the right; the others sit above their bar
  const sinks = new Set(graph.nodes.map((_, i) => i).filter((i) => !graph.links.some((l) => l.source === i)).map((i) => graph.nodes[i].name));
  const desc = `Pipeline of ${total} applications: ` + graph.links.map((l) => `${graph.nodes[l.source].name} to ${graph.nodes[l.target].name} ${l.value}`).join(", ");
  return (
    <div className="h-[340px]" role="img" aria-label={desc}>
      <ResponsiveContainer>
        <Sankey data={graph} nodePadding={30} nodeWidth={10} iterations={64} margin={{ top: 24, right: 190, bottom: 8, left: 8 }}
          link={(p: { sourceX: number; targetX: number; sourceY: number; targetY: number; sourceControlX: number; targetControlX: number; linkWidth: number; payload: { target: { name: string } } }) => (
            <path d={`M${p.sourceX},${p.sourceY}C${p.sourceControlX},${p.sourceY} ${p.targetControlX},${p.targetY} ${p.targetX},${p.targetY}`}
              fill="none" stroke={GOOD.has(p.payload.target.name) ? "rgb(var(--accent))" : "rgb(var(--band))"}
              strokeOpacity={GOOD.has(p.payload.target.name) ? 0.28 : 0.75} strokeWidth={Math.max(1, p.linkWidth)} />
          )}
          node={(p: { x: number; y: number; width: number; height: number; payload: { name: string; value: number } }) => (
            <g>
              <rect x={p.x} y={p.y} width={p.width} height={Math.max(2, p.height)} rx={2} fill={fill(p.payload.name)} />
              <text x={sinks.has(p.payload.name) ? p.x + p.width + 8 : p.x} y={sinks.has(p.payload.name) ? p.y + p.height / 2 : p.y - 7}
                dominantBaseline={sinks.has(p.payload.name) ? "middle" : "auto"} fontSize={13} fill="rgb(var(--ink))"
                paintOrder="stroke" stroke="rgb(var(--surface))" strokeWidth={3} strokeLinejoin="round">
                {p.payload.name} <tspan fill="rgb(var(--ink-2))" fontWeight={600}>{p.payload.value}</tspan>
              </text>
            </g>
          )}>
          <Tooltip content={({ payload }) => {
            const d = payload?.[0]?.payload as { source?: { name: string }; target?: { name: string }; value: number; name?: string } | undefined;
            if (!d) return null;
            return <div className="rounded-control border border-line bg-surface px-3 py-2 text-sm shadow-overlay">
              {d.source ? `${d.source.name} → ${d.target!.name}` : d.name}: <span className="num font-medium">{d.value}</span></div>;
          }} />
        </Sankey>
      </ResponsiveContainer>
    </div>
  );
}
