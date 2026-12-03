/** LIRES "lab results sheet" design tokens. Colours come from CSS variables in src/theme/tokens.css (light on
 * :root, dark on .dark), so every utility follows the light/dark setting. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const TOKENS = ["bg", "surface", "surface-2", "ink", "ink-2", "ink-3", "line", "line-strong", "accent", "accent-ink",
  "accent-soft", "track", "band", "median", "flag-low", "flag-low-soft", "critical", "critical-soft", "positive",
  "positive-soft", "sidebar", "sidebar-ink", "sidebar-muted", "sidebar-active", "series-1", "series-2", "series-3",
  "series-4"];

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { ...Object.fromEntries(TOKENS.map((t) => [t, v(t)])) },
      fontFamily: {
        sans: ["Public Sans Variable", "Public Sans", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      fontSize: {
        xs: ["12px", { lineHeight: "16px" }],
        sm: ["13px", { lineHeight: "18px" }],
        base: ["14px", { lineHeight: "22px" }],
        md: ["16px", { lineHeight: "24px" }],
        lg: ["20px", { lineHeight: "28px", letterSpacing: "-0.01em" }],
        xl: ["24px", { lineHeight: "32px", letterSpacing: "-0.015em" }],
        "2xl": ["30px", { lineHeight: "38px", letterSpacing: "-0.02em" }],
      },
      borderRadius: { DEFAULT: "6px", control: "6px", panel: "10px" },
      boxShadow: { overlay: "0 12px 32px -8px rgb(15 30 44 / 0.28), 0 2px 6px rgb(15 30 44 / 0.12)" },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
        panelIn: { from: { transform: "translateX(24px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
      },
      animation: { shimmer: "shimmer 1.4s ease-in-out infinite" },
    },
  },
  plugins: [],
};
