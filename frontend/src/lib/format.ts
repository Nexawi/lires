export const fmt = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });

export const bhd = (v: number | null | undefined) => (v ? `${fmt(v, 0)} BHD` : "—");

export const date = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const dateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

/** Design-system semantic bands: emerald ≥85, indigo ≥75 (threshold), amber 60–84, crimson <60 */
export function scoreTone(s: number | null | undefined, threshold = 75) {
  if (s === null || s === undefined) return { text: "text-outline", bar: "bg-outline", chip: "chip-neutral", label: "Pending" };
  if (s >= 85) return { text: "text-secondary", bar: "bg-secondary", chip: "chip-emerald", label: "High Strong Fit" };
  if (s >= threshold) return { text: "text-primary", bar: "bg-primary", chip: "chip-indigo", label: "Strong Competency" };
  if (s >= 60) return { text: "text-tertiary", bar: "bg-tertiary", chip: "chip-amber", label: "Marginal Alignment" };
  return { text: "text-error", bar: "bg-error", chip: "chip-crimson", label: "Below Requirements" };
}

export function carTone(car: number | null | undefined, ref = 20) {
  if (!car) return { text: "text-outline", chip: "chip-neutral", label: "Unknown" };
  if (car <= ref * 0.85) return { text: "text-secondary", chip: "chip-emerald", label: "Optimal Value" };
  if (car <= ref) return { text: "text-on-surface", chip: "chip-neutral", label: "Efficient" };
  if (car <= ref * 1.2) return { text: "text-tertiary", chip: "chip-amber", label: "Acceptable" };
  return { text: "text-error", chip: "chip-crimson", label: "Premium Cost" };
}

export const STATUS: Record<string, { label: string; chip: string }> = {
  received: { label: "Received", chip: "chip-neutral" },
  processing: { label: "Processing", chip: "chip-indigo" },
  evaluated: { label: "Under Review", chip: "chip-neutral" },
  shortlisted: { label: "Shortlisted", chip: "chip-emerald" },
  interview: { label: "Interview", chip: "chip-emerald" },
  hold: { label: "Talent Pool", chip: "chip-amber" },
  rejected: { label: "Declined", chip: "chip-crimson" },
  hired: { label: "Hired", chip: "chip-emerald" },
  failed: { label: "Failed", chip: "chip-crimson" },
  withdrawn: { label: "Withdrawn", chip: "chip-neutral" },
};

/** "Is this person good for the job?" — the evaluation's recommendation, shown prominently to companies. */
export function fitTone(level?: string) {
  // levels come from llm_engine.recommendation_for: strong | recommended | consider | decline
  return ({ strong: "chip-emerald", recommended: "chip-indigo", consider: "chip-amber", decline: "chip-crimson" } as Record<string, string>)[level || ""] || "chip-neutral";
}

export const EDU = ["none", "diploma", "bachelor", "master", "phd"] as const;
export const EDU_LABEL: Record<string, string> = { none: "Any", diploma: "Diploma", bachelor: "Bachelor's", master: "Master's", phd: "Ph.D." };

export const initials = (n?: string) =>
  (n || "?").replace(/-/g, " ").split(/\s+/).filter((p) => /^[A-Za-z]/.test(p)).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

/** Plain-language name of the scoring method, for HR users (never the model or server name). */
export const engineLabel = (engine?: string | null) =>
  !engine ? "—" : engine.toLowerCase().startsWith("ollama") ? "AI model" : "Rule-based backup";

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
