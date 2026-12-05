import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/** The "UN" monogram (upright U, italic N) on ink: browser tab, home screen, app icon. */
export async function monogram(size: number) {
  const [roman, italic] = await Promise.all([
    readFile(join(process.cwd(), "src/fonts/instrument-serif-latin-400-normal.ttf")),
    readFile(join(process.cwd(), "src/fonts/instrument-serif-latin-400-italic.ttf")),
  ]);
  const px = Math.round(size * 0.62);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0e0d0b", color: "#ede8df", borderRadius: size * 0.2 }}>
        <div style={{ display: "flex", alignItems: "baseline", fontSize: px, lineHeight: 1, marginTop: size * 0.04 }}>
          <span style={{ fontFamily: "Roman" }}>U</span>
          <span style={{ fontFamily: "Italic", marginLeft: size * 0.02 }}>N</span>
        </div>
      </div>
    ),
    { width: size, height: size, fonts: [{ name: "Roman", data: roman, weight: 400, style: "normal" }, { name: "Italic", data: italic, weight: 400, style: "italic" }] },
  );
}
