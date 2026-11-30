/**
 * The photo pipeline end to end: real images, real database, in-memory storage.
 */
import { existsSync, readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { claim, enqueue } from "@/features/jobs/queue";
import { originalKey, variantKey } from "@/features/photos/keys";
import { enqueuePhoto, runPhotoJobs } from "@/features/photos/jobs";
import { MemoryStorage } from "@/lib/storage/memory";
import { TEST_URL } from "../support/db";

let db: PrismaClient;
let storage: MemoryStorage;
let unitId: string;

beforeAll(async () => {
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_URL, max: 10 }) });
  const unit = await db.unit.create({
    data: {
      slug: `pipe-${Date.now()}`,
      number: 99,
      name: "Pipeline unit",
      type: "ONE_BHK",
      maxGuests: 2,
      beds: 1,
      bathrooms: 1,
      placeholderFields: ["photos", "view"],
    },
  });
  unitId = unit.id;
});
afterAll(async () => {
  await db.$disconnect();
});
beforeEach(async () => {
  storage = new MemoryStorage();
  await db.job.deleteMany({});
});

/** A 2400×1600 two-tone photo, stored with EXIF "rotate 90°" and GPS coordinates. */
async function phoneJpeg(width = 2400, height = 1600) {
  const left = sharp({ create: { width: width / 2, height, channels: 3, background: "#2a4d8f" } });
  const right = await sharp({ create: { width: width / 2, height, channels: 3, background: "#c9a35a" } }).png().toBuffer();
  const withGps = await left
    .extend({ right: width / 2, background: "#000" })
    .composite([{ input: right, left: width / 2, top: 0 }])
    .withExif({
      IFD0: { Make: "TestPhone", Model: "Pro" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 58/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "77/1 35/1 0/1" },
    })
    .jpeg({ quality: 90 })
    .toBuffer();
  // Orientation has to be set via withMetadata (withExif ignores it). EXIF/GPS is kept.
  return sharp(withGps).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
}

async function addPhoto(body: Buffer, ext = "jpg") {
  const photo = await db.photo.create({
    data: { unitId, originalKey: "pending", originalName: `test.${ext}`, mimeType: "image/jpeg", bytes: body.length, category: "ROOM" },
  });
  const key = originalKey(photo.id, 0, ext);
  await db.photo.update({ where: { id: photo.id }, data: { originalKey: key } });
  await storage.put("originals", key, body, { contentType: "image/jpeg" });
  await enqueuePhoto(db, photo.id, photo.variantVersion);
  return photo.id;
}

describe("photo pipeline", () => {
  it("rotates, strips metadata and writes every variant in AVIF and WebP", async () => {
    const original = await phoneJpeg();
    const inMeta = await sharp(original).metadata();
    expect(inMeta.orientation).toBe(6); // the input really says "rotate 90°"…
    expect(inMeta.exif?.includes(Buffer.from("TestPhone"))).toBe(true); // …and really carries EXIF/GPS

    const id = await addPhoto(original);
    const ready: string[] = [];
    const stats = await runPhotoJobs({ db, storage, onReady: (p) => void ready.push(p.id) });
    expect(stats).toEqual({ succeeded: 1, retried: 0, failed: 0 });
    expect(ready).toEqual([id]);

    const p = await db.photo.findUniqueOrThrow({ where: { id } });
    // EXIF orientation 6 = rotate 90°: the 2400×1600 landscape becomes 1600×2400 portrait.
    expect(p).toMatchObject({ status: "READY", width: 1600, height: 2400, orientation: "PORTRAIT", error: null });
    expect(p.widths).toEqual([480, 960, 1600]);
    expect(p.blurDataUrl).toMatch(/^data:image\/webp;base64,/);
    expect(p.palette.length).toBeGreaterThanOrEqual(2);
    expect(p.palette).toEqual(expect.arrayContaining([p.dominantColor]));

    for (const w of [480, 960, 1600]) {
      for (const fmt of ["avif", "webp"] as const) {
        const obj = storage.objects.get(`photos/${variantKey(id, 1, w, fmt)}`);
        expect(obj, `${w}.${fmt}`).toBeDefined();
        expect(obj!.contentType).toBe(`image/${fmt}`);
        const meta = await sharp(obj!.body).metadata();
        expect(meta.width).toBe(w);
        expect(meta.exif, `${w}.${fmt} must carry no EXIF/GPS`).toBeUndefined();
        expect(meta.orientation ?? 1).toBe(1);
      }
    }
    expect(storage.objects.has(`photos/${variantKey(id, 1, 2400, "webp")}`)).toBe(false); // never upscaled

    const unit = await db.unit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.placeholderFields).toEqual(["view"]); // "photos" cleared, nothing else touched
  });

  it("rejects photos under 1600px on the long edge, once, with a clear message", async () => {
    const small = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#555" } }).jpeg().toBuffer();
    const id = await addPhoto(small);
    const stats = await runPhotoJobs({ db, storage });
    expect(stats).toEqual({ succeeded: 0, retried: 0, failed: 1 }); // permanent: no retries
    const p = await db.photo.findUniqueOrThrow({ where: { id } });
    expect(p.status).toBe("FAILED");
    expect(p.error).toBe("This photo is 1200×800px. Photos need at least 1600px on the long side to look sharp on large screens.");
  });

  it("rejects non-images regardless of their file name", async () => {
    const id = await addPhoto(Buffer.from("%PDF-1.7 not a photo at all, honestly"), "jpg");
    await runPhotoJobs({ db, storage });
    expect((await db.photo.findUniqueOrThrow({ where: { id } })).error).toBe("This file isn't a JPG, PNG, HEIC or WebP image.");
  });

  it("retries transient failures with backoff, then gives up with a friendly message", async () => {
    const id = await addPhoto(await phoneJpeg());
    const flaky = new MemoryStorage();
    flaky.get = async () => {
      throw new Error("ECONNRESET");
    };
    expect(await runPhotoJobs({ db, storage: flaky })).toEqual({ succeeded: 0, retried: 1, failed: 0 });
    const job = await db.job.findFirstOrThrow({ where: { payload: { path: ["photoId"], equals: id } } });
    expect(job).toMatchObject({ status: "QUEUED", attempts: 1, lastError: "ECONNRESET" });
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 20_000); // backed off ~30s

    // Fast-forward through the remaining attempts.
    for (let i = 0; i < 3; i++) {
      await db.job.update({ where: { id: job.id }, data: { runAt: new Date(0) } });
      await runPhotoJobs({ db, storage: flaky });
    }
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("FAILED");
    const p = await db.photo.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ status: "FAILED", error: "Processing failed after several tries. Retry, or replace the file." });
  });

  it("reprocessing writes a new version and removes the old variants", async () => {
    const id = await addPhoto(await phoneJpeg());
    await runPhotoJobs({ db, storage });
    await db.photo.update({ where: { id }, data: { variantVersion: 2 } });
    await enqueuePhoto(db, id, 2);
    await runPhotoJobs({ db, storage });
    const keys = [...storage.objects.keys()].filter((k) => k.startsWith(`photos/${id}/`));
    expect(keys.length).toBe(6);
    expect(keys.every((k) => k.includes("/v2/"))).toBe(true);
  });

  it.skipIf(!existsSync("tests/fixtures/sample.heic"))("converts an iPhone HEIC", async () => {
    const id = await addPhoto(readFileSync("tests/fixtures/sample.heic"), "heic");
    await runPhotoJobs({ db, storage });
    const p = await db.photo.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ status: "READY", mimeType: "image/heic", width: 3992, height: 2992 });
    expect(p.widths).toEqual([480, 960, 1600, 2400, 3200]);
  }, 120_000);
});

describe("job queue", () => {
  it("never hands the same job to two runners", async () => {
    for (let i = 0; i < 30; i++) await enqueue(db, "PROCESS_PHOTO", { i });
    const runners = await Promise.all(Array.from({ length: 6 }, (_, i) => claim(db, `w${i}`, 10)));
    const ids = runners.flat().map((j) => j.id);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
  });

  it("deduplicates by key", async () => {
    expect(await enqueue(db, "PROCESS_PHOTO", {}, { dedupeKey: "same" })).not.toBeNull();
    expect(await enqueue(db, "PROCESS_PHOTO", {}, { dedupeKey: "same" })).toBeNull();
  });

  it("reclaims a job whose runner died mid-way", async () => {
    await enqueue(db, "PROCESS_PHOTO", {}, { dedupeKey: "crashy" });
    const [first] = await claim(db, "dies", 1);
    expect(await claim(db, "other", 1)).toHaveLength(0); // still locked
    await db.job.update({ where: { id: first.id }, data: { lockedAt: new Date(Date.now() - 11 * 60_000) } });
    const [again] = await claim(db, "rescuer", 1);
    expect(again.id).toBe(first.id);
    expect(again.attempts).toBe(2);
  });
});
