import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        washi: "#FAF7F2",
        warm: "#FFFFFF",
        sand: {
          DEFAULT: "#F2ECE1",
          dark: "#E6DDCE",
          line: "#DED5C5",
          border: "#786D5D",
        },
        sumi: {
          DEFAULT: "#1B2A4A",
          soft: "#2C3E63",
          muted: "#4B5568",
          stone: "#5A4636",
        },
        terracotta: {
          DEFAULT: "#C84B31",
          dark: "#A93B24",
          ink: "#9E351F",
          tint: "#FCEEE9",
        },
        matcha: {
          DEFAULT: "#2D6A4F",
          ink: "#1E503A",
          tint: "#E8F3EC",
        },
        amberink: {
          DEFAULT: "#6B4E16",
          tint: "#FBF3DF",
        },
        danger: {
          DEFAULT: "#8B2635",
          tint: "#FBECEF",
        },
      },
      fontFamily: {
        sans: ["var(--font-plus-jakarta)", "Plus Jakarta Sans", "system-ui", "sans-serif"],
        serif: ["var(--font-fraunces)", "Fraunces", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
