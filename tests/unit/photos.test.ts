import { theme } from "@/styles/theme.generated";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { backoffSeconds } from "@/features/jobs/queue";
import { chooseWidths, photoSrc, photoSrcSet, variantKey } from "@/features/photos/keys";
import { extractPalette } from "@/features/photos/palette";
import { acceptedByName, sniffImage } from "@/features/photos/sniff";

describe("sniffImage", () => {
  it("identifies real images by their bytes", async () => {
    const base = sharp({ create: { width: 8, height: 8, channels: 3, background: "#806040" } });
    expect(sniffImage(await base.clone().jpeg().toBuffer())).toBe("jpeg");
    expect(sniffImage(await base.clone().png().toBuffer())).toBe("png");
    expect(sniffImage(await base.clone().webp().toBuffer())).toBe("webp");
  });

  it("recognises HEIC by its ftyp brands, but not AVIF", () => {
    const ftyp = (major: string, ...compat: string[]) => {
      const brands = [major, "\0\0\0\0", ...compat].join("");
      const size = 8 + brands.length;
      return new Uint8Array([0, 0, 0, size, ...Buffer.from("ftyp"), ...Buffer.from(brands)]);
    };
    expect(sniffImage(ftyp("heic", "mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("mif1", "heic"))).toBe("heic");
    expect(sniffImage(ftyp("avif", "mif1", "avif"))).toBeNull();
  });

  it("rejects things that merely claim to be images", () => {
    expect(sniffImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImage(Buffer.from("%PDF-1.7 ......"))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it("pre-checks names and MIME types in the browser", () => {
    expect(acceptedByName("IMG_0042.HEIC", "")).toBe(true);
    expect(acceptedByName("photo.jpeg", "image/jpeg")).toBe(true);
    expect(acceptedByName("plan.pdf", "application/pdf")).toBe(false);
  });
});

describe("variant widths", () => {
  it("never upscales", () => {
    expect(chooseWidths(4032)).toEqual([480, 960, 1600, 2400, 3200]);
    expect(chooseWidths(2000)).toEqual([480, 960, 1600]);
    expect(chooseWidths(1067)).toEqual([480, 960]);
    expect(chooseWidths(300)).toEqual([300]);
  });

  it("builds versioned keys and srcsets", () => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://cdn.test/photos";
    const p = { id: "ph1", variantVersion: 3, widths: [480, 960, 1600] };
    expect(variantKey("ph1", 3, 960, "avif")).toBe("ph1/v3/960.avif");
    expect(photoSrc(p, 1000)).toBe("https://cdn.test/photos/ph1/v3/1600.webp");
    expect(photoSrc(p, 5000)).toBe("https://cdn.test/photos/ph1/v3/1600.webp");
    expect(photoSrcSet(p, "avif")).toBe(
      "https://cdn.test/photos/ph1/v3/480.avif 480w, https://cdn.test/photos/ph1/v3/960.avif 960w, https://cdn.test/photos/ph1/v3/1600.avif 1600w",
    );
    delete process.env.NEXT_PUBLIC_MEDIA_BASE_URL;
  });
});

describe("extractPalette", () => {
  it("returns the colour covering most of the image first", () => {
    const px: number[] = [];
    for (let i = 0; i < 300; i++) px.push(20, 30, 200); // blue: 75%
    for (let i = 0; i < 100; i++) px.push(220, 180, 40); // gold: 25%
    const { dominant, palette } = extractPalette(Uint8Array.from(px), 3, 2);
    expect(dominant).toBe("#141ec8");
    expect(palette).toEqual(["#141ec8", "#dcb428"]);
  });

  it("ignores transparent pixels and copes with empty input", () => {
    expect(extractPalette(Uint8Array.from([255, 0, 0, 0, 0, 255, 0, 255]), 4).dominant).toBe("#00ff00");
    expect(extractPalette(new Uint8Array(), 3).dominant).toBe(theme.colours.base);
  });
});

describe("job backoff", () => {
  it("doubles from 30 seconds and caps at 30 minutes", () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([30, 60, 120, 240]);
    expect(backoffSeconds(20)).toBe(1800);
  });
});
