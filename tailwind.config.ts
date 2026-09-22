import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0a0a0b",
        surface: "#131316",
        border: "#26262b",
        primary: "#22c55e",
        "primary-hover": "#16a34a",
        muted: "#a1a1aa",
      },
    },
  },
  plugins: [],
};

export default config;
