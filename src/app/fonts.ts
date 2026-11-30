import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";

/**
 * Display face. To swap in a licensed alternative later, replace the files and
 * keep the `--font-instrument-serif` variable name, or point `--font-display`
 * in src/styles/tokens.css at a new variable. Nothing else references the face.
 */
export const displaySerif = localFont({
  src: [
    { path: "../fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
  preload: true,
  fallback: ["Iowan Old Style", "Times New Roman", "serif"],
  adjustFontFallback: "Times New Roman",
});

/** UI / body face. */
export const uiSans = GeistSans;
