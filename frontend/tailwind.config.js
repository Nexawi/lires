/** "Executive Precision" design system — tokens taken from the Stitch DESIGN.md */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#0b1326", surface: "#0b1326", "surface-dim": "#0b1326", "surface-bright": "#31394d",
        "surface-container-lowest": "#060e20", "surface-container-low": "#131b2e", "surface-container": "#171f33",
        "surface-container-high": "#222a3d", "surface-container-highest": "#2d3449", "surface-variant": "#2d3449",
        "on-surface": "#dae2fd", "on-surface-variant": "#c7c4d8", outline: "#918fa1", "outline-variant": "#464555",
        primary: "#c3c0ff", "on-primary": "#1d00a5", "primary-container": "#4f46e5", "on-primary-container": "#dad7ff",
        "primary-fixed-dim": "#c3c0ff",
        secondary: "#4edea3", "on-secondary": "#003824", "secondary-container": "#00a572", "secondary-fixed": "#6ffbbe",
        tertiary: "#ffb95f", "on-tertiary": "#472a00", "tertiary-container": "#885500",
        error: "#ffb4ab", "on-error": "#690005", "error-container": "#93000a",
      },
      fontFamily: {
        body: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono Variable", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      fontSize: {
        "headline-xl": ["32px", { lineHeight: "40px", letterSpacing: "-0.025em", fontWeight: "700" }],
        "headline-lg": ["24px", { lineHeight: "32px", letterSpacing: "-0.02em", fontWeight: "600" }],
        "headline-md": ["20px", { lineHeight: "28px", letterSpacing: "-0.015em", fontWeight: "600" }],
        "headline-sm": ["16px", { lineHeight: "24px", letterSpacing: "-0.01em", fontWeight: "600" }],
        "body-lg": ["16px", { lineHeight: "26px" }],
        "body-md": ["14px", { lineHeight: "22px" }],
        "body-sm": ["12px", { lineHeight: "18px" }],
        "label-lg": ["14px", { lineHeight: "20px", letterSpacing: "-0.01em", fontWeight: "600" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.01em", fontWeight: "500" }],
        "label-sm": ["10px", { lineHeight: "14px", letterSpacing: "0.04em", fontWeight: "500" }],
      },
      spacing: {
        "space-xs": "0.25rem", "space-sm": "0.5rem", "space-md": "1rem", "space-lg": "1.5rem", "space-xl": "2.5rem",
        gutter: "1.25rem", margin: "1.5rem",
      },
      borderRadius: { DEFAULT: "0.25rem", lg: "0.5rem", xl: "0.75rem", "2xl": "1rem" },
    },
  },
  plugins: [],
};
