/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { PREPAINT_SCRIPT } from "./src/theme/prepaint";

/** The theme is applied before the app loads, so the first paint never shows the wrong theme. */
const prepaint = { name: "lires-prepaint", transformIndexHtml: (html: string) => html.replace("<!--lires:prepaint-->", `<script>${PREPAINT_SCRIPT}</script>`) };

export default defineConfig({
  plugins: [react(), prepaint],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          pdf: ["pdfjs-dist"],
          vendor: ["react", "react-dom", "react-router-dom", "axios", "@tanstack/react-query"],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: process.env.VITE_API_PROXY || "http://localhost:5000", changeOrigin: true } },
  },
  test: { environment: "jsdom", setupFiles: "src/test/setup.ts", css: false },
});
