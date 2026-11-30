import { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Two-column frame shared by login, registration and password pages. */
export function AuthFrame({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <section className="relative hidden lg:flex flex-col justify-between p-space-xl bg-surface-container-lowest overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-primary-container/20 blur-3xl" />
        <div className="absolute -bottom-40 right-0 w-[420px] h-[420px] rounded-full bg-secondary/10 blur-3xl" />
        <Link to="/careers" className="relative flex items-center gap-space-sm">
          <img src="/favicon.svg" className="h-10 w-10" alt="" />
          <div>
            <div className="text-headline-md font-bold tracking-tight uppercase">LIRES</div>
            <div className="font-mono text-label-sm text-primary uppercase tracking-wider">LLM-Based Intelligent Recruitment Evaluation System</div>
          </div>
        </Link>
        <div className="relative max-w-lg">
          {side || (
            <>
              <h1 className="text-headline-xl text-on-surface">One platform for candidates and the companies hiring them.</h1>
              <p className="mt-space-md text-body-lg text-on-surface-variant">
                Candidates apply with one CV and follow every step. Companies get AI-scored, ranked applicants,
                multi-level benchmarks and the Cost-to-Ability Ratio — with interviews scheduled in the same place.
              </p>
              <div className="mt-space-lg grid grid-cols-3 gap-space-sm">
                {[["0–100", "Suitability score"], ["Ranked", "Per job, per company"], ["Live", "Status & interviews"]].map(([a, b]) => (
                  <div key={a} className="card-tight">
                    <div className="font-mono text-headline-sm text-secondary">{a}</div>
                    <div className="font-mono text-label-sm text-on-surface-variant mt-1">{b}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="relative font-mono text-label-sm text-outline">
          Applied Science University · CSC 426 Graduation Project · Supervisor: Prof. Hilal Al-Bayatti
        </div>
      </section>
      <section className="flex items-center justify-center p-space-lg">
        <div className="w-full max-w-md flex flex-col gap-space-md">
          <Link to="/careers" className="lg:hidden flex items-center gap-space-sm mb-space-sm">
            <img src="/favicon.svg" className="h-9 w-9" alt="" /><span className="text-headline-md font-bold">LIRES</span>
          </Link>
          {children}
        </div>
      </section>
    </div>
  );
}

export function PasswordInput({ value, onChange, autoComplete = "current-password", placeholder = "••••••••" }: {
  value: string; onChange: (v: string) => void; autoComplete?: string; placeholder?: string;
}) {
  return <input className="input" type="password" autoComplete={autoComplete} required minLength={8}
    value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />;
}
