import { photoSrc, photoSrcSet, type PhotoForUrl } from "@/features/photos/keys";
import { cx } from "./primitives";

export type NovaPhoto = PhotoForUrl & {
  width: number | null;
  height: number | null;
  blurDataUrl: string | null;
  focalX: number;
  focalY: number;
  altText: string | null;
};

/**
 * Every photo on the site goes through this: AVIF first, WebP fallback, our own
 * pre-built widths (no image optimiser), blur placeholder, focal-point cropping,
 * and intrinsic size, so layout never shifts.
 */
export function NovaImage({
  photo,
  sizes,
  priority = false,
  className,
  alt,
  fit = "cover",
}: {
  photo: NovaPhoto;
  sizes: string;
  priority?: boolean;
  className?: string;
  alt?: string;
  /** "contain" shows the whole photo (gallery); "cover" fills the frame around the focal point. */
  fit?: "cover" | "contain";
}) {
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={photoSrcSet(photo, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={photoSrcSet(photo, "webp")} sizes={sizes} />
      <img
        src={photoSrc(photo, 1600)}
        alt={alt ?? photo.altText ?? ""}
        width={photo.width ?? undefined}
        height={photo.height ?? undefined}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding={priority ? "sync" : "async"}
        className={cx(fit === "contain" ? "object-contain" : "object-cover", className)}
        style={{
          objectPosition: `${photo.focalX * 100}% ${photo.focalY * 100}%`,
          backgroundImage: photo.blurDataUrl && fit === "cover" ? `url(${photo.blurDataUrl})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: `${photo.focalX * 100}% ${photo.focalY * 100}%`,
        }}
      />
    </picture>
  );
}
