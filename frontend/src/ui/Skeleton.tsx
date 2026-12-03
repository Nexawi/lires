import { cls } from "../lib/format";

const block = "bg-track bg-[linear-gradient(90deg,transparent,rgb(var(--surface)/0.55),transparent)] bg-[length:200%_100%] " +
  "animate-shimmer motion-reduce:animate-none";

function Busy({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div aria-busy="true" className={className}><span className="sr-only">Loading</span>{children}</div>;
}

const size = (v?: number | string) => (typeof v === "number" ? `${v}px` : v);

export function Skeleton({ w = "100%", h = 12, radius = 4 }: { w?: number | string; h?: number | string; radius?: number }) {
  return <Busy className="inline-block"><span aria-hidden className={cls("block", block)}
    style={{ width: size(w), height: size(h), borderRadius: radius }} /></Busy>;
}

const Bar = ({ w, h = 12, r = 4 }: { w: number | string; h?: number; r?: number }) =>
  <span aria-hidden className={cls("block", block)} style={{ width: size(w), height: h, borderRadius: r }} />;

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return <Busy className="flex flex-col gap-2">{Array.from({ length: lines }, (_, i) =>
    <Bar key={i} w={i === lines - 1 ? "62%" : "100%"} />)}</Busy>;
}

export function SkeletonRow({ cols }: { cols: number }) {
  return <tr aria-hidden className="border-b border-line">{Array.from({ length: cols }, (_, i) =>
    <td key={i} className="h-11 px-4"><Bar w={i === 0 ? "70%" : "48%"} /></td>)}</tr>;
}

export function SkeletonTable({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  return <Busy className="rounded-panel border border-line bg-surface overflow-hidden">
    <table className="w-full"><tbody>
      <tr aria-hidden className="border-b border-line bg-surface-2">{Array.from({ length: cols }, (_, i) =>
        <td key={i} className="h-9 px-4"><Bar w="40%" h={10} /></td>)}</tr>
      {Array.from({ length: rows }, (_, i) => <SkeletonRow key={i} cols={cols} />)}
    </tbody></table>
  </Busy>;
}

export function SkeletonChart({ height = 220 }: { height?: number }) {
  return <Busy className="rounded-panel border border-line bg-surface p-4">
    <Bar w="30%" h={14} />
    <div className="mt-4 flex items-end gap-2" style={{ height: height - 48 }}>
      {[0.45, 0.7, 0.55, 0.9, 0.62, 0.38, 0.74].map((f, i) => <Bar key={i} w="100%" h={Math.round((height - 48) * f)} r={3} />)}
    </div>
  </Busy>;
}

export function PageSkeleton({ variant = "table" }: { variant?: "table" | "detail" | "dashboard" | "form" }) {
  return (
    <Busy className="flex flex-col gap-6">
      <div className="flex flex-col gap-2"><Bar w={220} h={22} /><Bar w={340} h={12} /></div>
      {variant === "table" && <SkeletonTableBody />}
      {variant === "dashboard" && <>
        <div className="flex gap-10">{[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-2"><Bar w={90} h={10} /><Bar w={60} h={22} /></div>)}</div>
        <SkeletonTableBody rows={5} />
      </>}
      {variant === "detail" && <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-5">{[90, 100, 100, 75, 100, 60].map((w, i) => <Bar key={i} w={`${w}%`} />)}</div>
        <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-5">{[70, 100, 85].map((w, i) => <Bar key={i} w={`${w}%`} />)}</div>
      </div>}
      {variant === "form" && <div className="flex max-w-xl flex-col gap-5">{[0, 1, 2, 3].map((i) =>
        <div key={i} className="flex flex-col gap-2"><Bar w={120} h={10} /><Bar w="100%" h={36} r={6} /></div>)}</div>}
    </Busy>
  );
}

function SkeletonTableBody({ rows = 7 }: { rows?: number }) {
  return <div className="rounded-panel border border-line bg-surface overflow-hidden">
    <div className="h-9 border-b border-line bg-surface-2" />
    {Array.from({ length: rows }, (_, i) => <div key={i} className="flex h-11 items-center gap-6 border-b border-line px-4 last:border-0">
      <Bar w="22%" /><Bar w="30%" h={8} /><Bar w="12%" /><Bar w="10%" /></div>)}
  </div>;
}
