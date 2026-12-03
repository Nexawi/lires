/** The LIRES mark: an "L" whose base is a reference-range bar, with the value marker past the range.
 * Colours come from the current context (currentColor for the stem; the band and marker from tokens). */
export function LiresMark({ size = 28, tone = "sidebar" }: { size?: number; tone?: "sidebar" | "page" }) {
  const stem = tone === "sidebar" ? "rgb(var(--sidebar-ink))" : "rgb(var(--ink))";
  const track = tone === "sidebar" ? "rgb(var(--sidebar-muted) / 0.45)" : "rgb(var(--track))";
  const band = tone === "sidebar" ? "rgb(var(--sidebar-active))" : "rgb(var(--band))";
  const marker = tone === "sidebar" ? "rgb(var(--sidebar-ink))" : "rgb(var(--accent))";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="LIRES" className="shrink-0">
      <rect x="6" y="21.5" width="22" height="4.5" rx="2.25" fill={track} />
      <rect x="12.5" y="21.5" width="8.5" height="4.5" rx="1.5" fill={band} />
      <rect x="6" y="4" width="4.5" height="22" rx="2.25" fill={stem} />
      <circle cx="25" cy="23.75" r="3.6" fill={marker} stroke={tone === "sidebar" ? "rgb(var(--sidebar))" : "rgb(var(--surface))"} strokeWidth="1.6" />
    </svg>
  );
}
