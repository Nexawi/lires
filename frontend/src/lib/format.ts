export const fmt = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });

export const bhd = (v: number | null | undefined) => (v ? `${fmt(v, 0)} BHD` : "—");

export const date = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const dateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

export const EDU = ["none", "diploma", "bachelor", "master", "phd"] as const;
export const EDU_LABEL: Record<string, string> = { none: "Any", diploma: "Diploma", bachelor: "Bachelor's", master: "Master's", phd: "Ph.D." };

export const initials = (n?: string) =>
  (n || "?").replace(/-/g, " ").split(/\s+/).filter((p) => /^[A-Za-z]/.test(p)).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

/** Plain-language name of the scoring method, for HR users (never the model or server name). */
export const engineLabel = (engine?: string | null) =>
  !engine ? "—" : engine.toLowerCase().startsWith("ollama") ? "AI model" : "Rule-based backup";

const HONORIFIC = /^(dr|prof|eng|mr|mrs|ms|miss|sheikh|shaikha)\.?$/i;
/** First name for a greeting, skipping titles such as "Dr." */
export const firstName = (name?: string | null) => name?.split(/\s+/).find((w) => w && !HONORIFIC.test(w));

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
