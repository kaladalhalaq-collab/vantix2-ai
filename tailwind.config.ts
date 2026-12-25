import type { Config } from "tailwindcss";
export default { content: ["./src/**/*.{ts,tsx}"], theme: { extend: {
  colors: { bg: "#07080B", deep: "#040507", panel: "#101217", surface: "#171A20", accent: "#C51E3A", glow: "#E52C4B", ink: "#F5F5F7", muted: "#959BA7", good: "#3DD68C", warn: "#F0B45A" },
  fontFamily: { sans: ["'Geist Variable'", "'IBM Plex Sans Arabic'", "sans-serif"], mono: ["ui-monospace", "SFMono-Regular", "'Geist Mono Variable'", "monospace"] },
  boxShadow: { red: "0 8px 28px -8px rgba(229,44,75,.55), inset 0 1px 0 rgba(255,255,255,.18)", lift: "0 24px 60px -20px rgba(0,0,0,.9)" },
} }, plugins: [] } satisfies Config;
