/**
 * Identify an image by its first bytes, never by its file name or the browser's
 * claimed type. Returns null for anything we don't accept.
 */
export type ImageKind = "jpeg" | "png" | "webp" | "heic";

export const ACCEPTED_MIME: Record<ImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

export function sniffImage(buf: Uint8Array): ImageKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp") {
    // Major brand at 8–12, compatible brands follow. AVIF ("avif") is deliberately not accepted as HEIC.
    const brands = [ascii(8, 12)];
    const boxSize = (buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3];
    for (let i = 16; i + 4 <= Math.min(boxSize, buf.length); i += 4) brands.push(ascii(i, i + 4));
    if (brands.some((b) => HEIF_BRANDS.has(b)) && !brands.includes("avif")) return "heic";
  }
  return null;
}

/** Extension for the stored original. */
export function extensionFor(kind: ImageKind) {
  return kind === "jpeg" ? "jpg" : kind;
}

/** What the browser can claim before upload (cheap pre-check; the server re-checks bytes). */
export function acceptedByName(name: string, mime: string) {
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(name) || /^image\/(jpeg|png|webp|heic|heif)$/.test(mime);
}
