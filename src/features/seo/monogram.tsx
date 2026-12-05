import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { theme } from "@/styles/theme.generated";

/** The "UN" monogram, upright Instrument Serif in base-raised on the accent: browser tab, home screen, app icon. */
export async function monogram(size: number) {
  const roman = await readFile(join(process.cwd(), "src/fonts/instrument-serif-latin-400-normal.ttf"));
  const px = Math.round(size * 0.6);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: theme.colours.accent, color: theme.colours.baseRaised, borderRadius: size * 0.2 }}>
        <div style={{ display: "flex", alignItems: "baseline", fontSize: px, lineHeight: 1, marginTop: size * 0.04, fontFamily: "Display" }}>
          <span>U</span>
          <span style={{ marginLeft: size * 0.01 }}>N</span>
        </div>
      </div>
    ),
    { width: size, height: size, fonts: [{ name: "Display", data: roman, weight: 400, style: "normal" }] },
  );
}
