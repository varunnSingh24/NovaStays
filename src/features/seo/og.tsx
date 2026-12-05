import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { variantKey } from "@/features/photos/keys";
import { storage } from "@/lib/storage";
import { theme } from "@/styles/theme.generated";

/**
 * Share images (1200×630) for links on WhatsApp, iMessage, social media.
 * The photo comes from our own variants (WebP, converted to JPEG for the
 * renderer); the type is the site's display serif. Plain text if a residence
 * has no photo yet.
 */
export const OG_SIZE = { width: 1200, height: 630 };
const { base: BASE, text: TEXT, accent: ACCENT, textSoft: TEXT_SOFT } = theme.colours;

let font: Promise<Buffer> | null = null;
const serif = () => (font ??= readFile(join(process.cwd(), "src/fonts/instrument-serif-latin-400-normal.ttf")));

export type OgPhoto = { id: string; variantVersion: number; widths: number[] };

async function photoDataUrl(p: OgPhoto | null) {
  if (!p?.widths.length) return null;
  const w = p.widths.find((x) => x >= 1200) ?? p.widths[p.widths.length - 1];
  try {
    const webp = await storage().get("photos", variantKey(p.id, p.variantVersion, w, "webp"));
    const jpeg = await sharp(webp).resize(1200, 630, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Logo A as the title: URBAN NOVA in spaced capitals over STAYS between brass rules. */
function Wordmark() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
      <div style={{ display: "flex", fontSize: 88, lineHeight: 1, letterSpacing: 26, color: TEXT, fontFamily: "Serif" }}>URBAN NOVA</div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 18, marginLeft: 4 }}>
        <div style={{ display: "flex", width: 56, height: 1, backgroundColor: ACCENT }} />
        <div style={{ display: "flex", fontSize: 20, letterSpacing: 12, color: TEXT, fontFamily: "Serif" }}>STAYS</div>
        <div style={{ display: "flex", width: 56, height: 1, backgroundColor: ACCENT }} />
      </div>
    </div>
  );
}

export async function ogImage({ title, kicker, line, photo, wordmark = false }: { title: string; kicker: string; line?: string | null; photo: OgPhoto | null; wordmark?: boolean }) {
  const [img, fontData] = await Promise.all([photoDataUrl(photo), serif()]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: BASE }}>
        {img ? <img src={img} width={1200} height={630} style={{ position: "absolute", inset: 0, objectFit: "cover" }} alt="" /> : null}
        <div style={{ position: "absolute", inset: 0, display: "flex", background: img ? `linear-gradient(180deg, ${BASE}00 30%, ${BASE}eb 82%)` : BASE }} />
        <div style={{ position: "absolute", left: 64, right: 64, bottom: 56, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, textTransform: "uppercase", color: ACCENT, fontFamily: "Serif" }}>{kicker}</div>
          {wordmark ? <Wordmark /> : <div style={{ display: "flex", fontSize: 92, lineHeight: 1, color: TEXT, fontFamily: "Serif" }}>{title}</div>}
          {line ? <div style={{ display: "flex", fontSize: 32, marginTop: wordmark ? 22 : 0, color: TEXT_SOFT, fontFamily: "Serif" }}>{line}</div> : null}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: "Serif", data: fontData, style: "normal", weight: 400 }] },
  );
}
