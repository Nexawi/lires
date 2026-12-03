import { ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { LiresMark } from "../../shell/LiresMark";
import { Icon, RangeBar } from "../../ui";

/** An example result slip: what a recruiter sees for one applicant (labelled as an example, synthetic data). */
function ExampleSlip() {
  const rows: [string, number, [number, number], number][] = [
    ["Python", 92, [58, 80], 70], ["System design", 61, [55, 78], 68], ["Communication", 74, [60, 82], 71],
  ];
  return (
    <div className="rounded-panel bg-surface p-5 text-ink shadow-overlay">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-ink-2">Example result</span>
        <span className="text-sm text-ink-3">Backend engineer · 24 applicants</span>
      </div>
      <div className="mt-3 border-b border-line pb-3">
        <div className="mb-1 text-sm text-ink-2">Suitability</div>
        <RangeBar mode="pool" label="Suitability" value={87} band={[64, 79]} median={71} percentile={88} size="md" />
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map(([name, v, band, med]) => (
          <div key={name} className="grid grid-cols-[120px_1fr] items-center gap-3">
            <span className="text-sm text-ink-2">{name}</span>
            <RangeBar mode="pool" label={name} value={v} band={band} median={med} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-3">Shaded: the middle half of applicants. Flags mark scores outside it.</p>
    </div>
  );
}

/** Two-column frame shared by sign-in, registration and password pages. */
export function AuthFrame({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="hidden flex-col justify-between gap-10 bg-sidebar px-12 py-10 text-sidebar-ink lg:flex">
        <Link to="/careers" className="flex items-center gap-3 self-start">
          <LiresMark size={34} />
          <span className="text-[17px] font-semibold tracking-[0.14em]">LIRES</span>
        </Link>
        <div className="max-w-[460px]">
          {side ?? <>
            <h1 className="text-2xl font-semibold text-white">Every applicant, measured against the job.</h1>
            <p className="mt-3 text-md text-sidebar-ink/80">
              Candidates apply once with their CV and follow each step. Companies see every applicant scored
              against the job's rubric, set against the rest of the pool, with interviews scheduled in the same place.
            </p>
            <div className="mt-8"><ExampleSlip /></div>
          </>}
        </div>
        <p className="text-sm text-sidebar-muted">Applied Science University · CSC 426 graduation project · Supervisor: Prof. Hilal Al-Bayatti</p>
      </section>
      <section className="flex items-center justify-center px-6 py-10">
        <div className="flex w-full max-w-[420px] flex-col gap-6">
          <Link to="/careers" className="flex items-center gap-2.5 lg:hidden">
            <LiresMark size={30} tone="page" /><span className="text-md font-semibold tracking-[0.14em]">LIRES</span>
          </Link>
          {children}
        </div>
      </section>
    </div>
  );
}

export function PasswordInput({ id, value, onChange, autoComplete = "current-password", describedBy }: {
  id: string; value: string; onChange: (v: string) => void; autoComplete?: string; describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} required minLength={8} value={value}
        aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-control border border-line-strong bg-surface px-3 pr-10 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25" />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-control text-ink-3 hover:text-ink">
        <Icon n={show ? "visibility_off" : "visibility"} className="text-[18px]" />
      </button>
    </div>
  );
}

export function AuthHeading({ title, summary }: { title: string; summary?: string }) {
  return <div><h2 className="text-xl font-semibold">{title}</h2>{summary && <p className="mt-1 text-base text-ink-2">{summary}</p>}</div>;
}
