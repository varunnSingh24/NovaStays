/**
 * Storage keys and public URLs for photos. Safe to import on the client.
 *
 * Variant keys are versioned and immutable: a reprocess bumps `variantVersion`,
 * so CDNs and browsers can cache every variant forever.
 */

export const VARIANT_WIDTHS = [480, 960, 1600, 2400, 3200] as const;
export const VARIANT_FORMATS = ["avif", "webp"] as const;
export type VariantFormat = (typeof VARIANT_FORMATS)[number];
export const MIN_LONG_EDGE = 1600;

export function originalKey(photoId: string, revision: number, ext: string) {
  return `${photoId}/original-${revision}.${ext}`;
}

export function variantPrefix(photoId: string, variantVersion: number) {
  return `${photoId}/v${variantVersion}/`;
}

export function variantKey(photoId: string, variantVersion: number, width: number, format: VariantFormat) {
  return `${variantPrefix(photoId, variantVersion)}${width}.${format}`;
}

/** Widths to generate: never upscale. Always at least one variant. */
export function chooseWidths(imageWidth: number): number[] {
  const widths = VARIANT_WIDTHS.filter((w) => w <= imageWidth);
  return widths.length ? widths : [Math.min(imageWidth, VARIANT_WIDTHS[0])];
}

function mediaBase() {
  return (
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL ??
    `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/photos`
  ).replace(/\/$/, "");
}

export function mediaUrl(key: string) {
  return `${mediaBase()}/${key}`;
}

export type PhotoForUrl = { id: string; variantVersion: number; widths: number[] };

export function photoSrc(p: PhotoForUrl, targetWidth: number, format: VariantFormat = "webp") {
  const w = p.widths.find((x) => x >= targetWidth) ?? p.widths.at(-1)!;
  return mediaUrl(variantKey(p.id, p.variantVersion, w, format));
}

export function photoSrcSet(p: PhotoForUrl, format: VariantFormat) {
  return p.widths.map((w) => `${mediaUrl(variantKey(p.id, p.variantVersion, w, format))} ${w}w`).join(", ");
}
