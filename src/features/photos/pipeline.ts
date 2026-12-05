/**
 * Photo processing: original → AVIF + WebP variants, blur placeholder, colours.
 *
 * 1. Read the original from the private `originals` bucket.
 * 2. Identify it by its bytes. HEIC (iPhone) is decoded with heic-convert, because
 *    sharp's prebuilt libvips has no HEVC decoder.
 * 3. Auto-rotate from EXIF, convert to sRGB, flatten, and decode ONCE to raw pixels.
 *    Every variant is encoded from those raw pixels, so EXIF/GPS metadata cannot
 *    survive into a published file.
 * 4. Reject anything under 1600px on the long edge (permanent, not retried).
 * 5. Write versioned variants, then mark the photo READY in one update.
 */
import convertHeic from "heic-convert";
import sharp, { type Sharp } from "sharp";
import type { PrismaClient } from "@/generated/prisma/client";
import type { StorageDriver } from "@/lib/storage/types";
import { MIN_LONG_EDGE, VARIANT_FORMATS, chooseWidths, variantKey, variantPrefix } from "./keys";
import { extractPalette } from "./palette";
import { ACCEPTED_MIME, sniffImage } from "./sniff";
import { theme } from "@/styles/theme.generated";

/** A failure that retrying won't fix (too small, not an image). Shown to the admin as-is. */
export class PermanentPhotoError extends Error {}

const ENCODE = {
  avif: (s: Sharp) => s.avif({ quality: 52, effort: 4, chromaSubsampling: "4:2:0" }),
  webp: (s: Sharp) => s.webp({ quality: 80, effort: 4, smartSubsample: true }),
} as const;

const CONTENT_TYPE = { avif: "image/avif", webp: "image/webp" } as const;

export type ProcessDeps = {
  db: PrismaClient;
  storage: StorageDriver;
  /** Called after a photo becomes READY (the job runner revalidates public pages here). */
  onReady?: (photo: { id: string; unitId: string | null }) => Promise<void> | void;
};

async function decodeToRaw(original: Buffer) {
  const kind = sniffImage(original);
  if (!kind) throw new PermanentPhotoError("This file isn't a JPG, PNG, HEIC or WebP image.");

  const input =
    kind === "heic" ? Buffer.from(await convertHeic({ buffer: original, format: "JPEG", quality: 0.96 })) : original;

  const { data, info } = await sharp(input, { failOn: "error", limitInputPixels: 268_000_000 })
    .rotate() // apply EXIF orientation
    .toColourspace("srgb")
    .flatten({ background: theme.colours.base })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { kind, raw: data, width: info.width, height: info.height, channels: info.channels as 3 | 4 };
}

export async function processPhoto(photoId: string, deps: ProcessDeps): Promise<"ready" | "skipped"> {
  const { db, storage } = deps;
  const photo = await db.photo.findUnique({ where: { id: photoId } });
  if (!photo || photo.deletedAt) return "skipped";

  await db.photo.update({ where: { id: photoId }, data: { status: "PROCESSING", error: null } });

  const original = await storage.get("originals", photo.originalKey);
  const { kind, raw, width, height, channels } = await decodeToRaw(original);

  const longEdge = Math.max(width, height);
  if (longEdge < MIN_LONG_EDGE) {
    throw new PermanentPhotoError(
      `This photo is ${width}×${height}px. Photos need at least ${MIN_LONG_EDGE}px on the long side to look sharp on large screens.`,
    );
  }

  const fromRaw = () => sharp(raw, { raw: { width, height, channels } });
  const widths = chooseWidths(width);
  const version = photo.variantVersion;

  // Sequential on purpose: AVIF at 3200px is CPU- and memory-heavy, and a
  // serverless function has one or two cores.
  for (const w of widths) {
    for (const format of VARIANT_FORMATS) {
      const body = await ENCODE[format](fromRaw().resize({ width: w, withoutEnlargement: true })).toBuffer();
      await storage.put("photos", variantKey(photo.id, version, w, format), body, {
        contentType: CONTENT_TYPE[format],
        cacheControl: "31536000",
      });
    }
  }

  const blur = await fromRaw().resize({ width: 20 }).webp({ quality: 45 }).toBuffer();
  const thumb = await fromRaw().resize({ width: 64, height: 64, fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const { dominant, palette } = extractPalette(thumb.data, thumb.info.channels as 3 | 4);

  const ratio = width / height;
  await db.$transaction([
    db.photo.update({
      where: { id: photo.id },
      data: {
        status: "READY",
        error: null,
        mimeType: ACCEPTED_MIME[kind],
        bytes: original.length,
        width,
        height,
        orientation: ratio > 1.05 ? "LANDSCAPE" : ratio < 0.95 ? "PORTRAIT" : "SQUARE",
        widths,
        blurDataUrl: `data:image/webp;base64,${blur.toString("base64")}`,
        dominantColor: dominant,
        palette,
      },
    }),
    // A unit with at least one ready photo no longer "needs photos".
    ...(photo.unitId
      ? [
          db.$executeRaw`UPDATE "Unit" SET "placeholderFields" = array_remove("placeholderFields", 'photos'), "updatedAt" = now()
                         WHERE id = ${photo.unitId} AND 'photos' = ANY("placeholderFields")`,
        ]
      : []),
  ]);

  // Remove variants from earlier versions (after a reprocess or replace).
  const stale = (await storage.list("photos", `${photo.id}/`)).filter((k) => !k.startsWith(variantPrefix(photo.id, version)));
  if (stale.length) await storage.remove("photos", stale);

  await deps.onReady?.({ id: photo.id, unitId: photo.unitId });
  return "ready";
}

/** Mark a photo FAILED with a message the admin can act on. */
export async function failPhoto(db: PrismaClient, photoId: string, message: string) {
  await db.photo.update({ where: { id: photoId }, data: { status: "FAILED", error: message.slice(0, 500) } });
}
