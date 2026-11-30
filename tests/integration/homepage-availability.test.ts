/**
 * Phase 3 on a real database: which residences /stay offers for a set of
 * dates, and the homepage preview showing drafts (copy and photo slots).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { findAvailable } from "@/features/booking/availability";
import { getHomepagePreview } from "@/features/homepage/data";
import { db } from "@/lib/db";
import { insertBlock, insertBooking, pool } from "../support/db";

let raw: pg.Pool;
beforeAll(() => {
  raw = pool(4);
});
afterAll(async () => {
  await raw.end();
  await db.$disconnect();
});

let n = 0;
async function residence(o: { status?: "PUBLISHED" | "DRAFT"; maxGuests?: number; rate?: number; minNights?: number; maxNights?: number; season?: { start: string; end: string; minNights: number } } = {}) {
  const slug = `av-${Date.now().toString(36)}-${n++}`;
  const u = await db.unit.create({
    data: {
      slug, number: 900 + n, name: `Residence ${slug}`, type: "TWO_BHK", status: o.status ?? "PUBLISHED", maxGuests: o.maxGuests ?? 4, beds: 2, bathrooms: 2,
      ratePlan: {
        create: {
          baseNightlyPaise: o.rate ?? 1_500_000, minNights: o.minNights ?? 1, maxNights: o.maxNights ?? null,
          seasons: o.season ? { create: { name: "Test season", startDate: new Date(o.season.start), endDate: new Date(o.season.end), minNights: o.season.minNights } } : undefined,
        },
      },
    },
  });
  const guest = await db.guest.create({ data: { fullName: "Test guest" } });
  return { unitId: u.id, guestId: guest.id };
}

const offered = async (ids: string[], from: string, to: string, guests = 2) => {
  const list = await findAvailable({ from, to, guests });
  return ids.filter((id) => list.some((u) => u.id === id));
};

describe("availability for /stay", () => {
  it("offers a free published residence and respects confirmed bookings, with back-to-back stays allowed", async () => {
    const a = await residence();
    await insertBooking(raw, { ...a, checkIn: "2031-03-10", checkOut: "2031-03-13", status: "CONFIRMED" });
    expect(await offered([a.unitId], "2031-03-01", "2031-03-04")).toEqual([a.unitId]);
    expect(await offered([a.unitId], "2031-03-12", "2031-03-15")).toEqual([]);
    expect(await offered([a.unitId], "2031-03-13", "2031-03-15")).toEqual([a.unitId]); // check-in on their check-out day
    expect(await offered([a.unitId], "2031-03-07", "2031-03-10")).toEqual([a.unitId]);
  });

  it("an unexpired hold blocks the dates; an expired one doesn't", async () => {
    const live = await residence();
    const stale = await residence();
    await insertBooking(raw, { ...live, checkIn: "2031-04-10", checkOut: "2031-04-12", status: "HELD", holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
    await insertBooking(raw, { ...stale, checkIn: "2031-04-10", checkOut: "2031-04-12", status: "HELD", holdExpiresAt: new Date(Date.now() - 60_000).toISOString() });
    expect(await offered([live.unitId, stale.unitId], "2031-04-11", "2031-04-13")).toEqual([stale.unitId]);
  });

  it("owner blocks and cancelled bookings", async () => {
    const blocked = await residence();
    const cancelled = await residence();
    await insertBlock(raw, { unitId: blocked.unitId, startDate: "2031-05-01", endDate: "2031-05-05" });
    await insertBooking(raw, { ...cancelled, checkIn: "2031-05-01", checkOut: "2031-05-05", status: "CANCELLED" });
    expect(await offered([blocked.unitId, cancelled.unitId], "2031-05-04", "2031-05-06")).toEqual([cancelled.unitId]);
  });

  it("party size, drafts and unpriced residences are never offered", async () => {
    const small = await residence({ maxGuests: 2 });
    const draft = await residence({ status: "DRAFT" });
    const unpriced = await residence({ rate: 0 });
    expect(await offered([small.unitId, draft.unitId, unpriced.unitId], "2031-06-01", "2031-06-03", 3)).toEqual([]);
    expect(await offered([small.unitId], "2031-06-01", "2031-06-03", 2)).toEqual([small.unitId]);
  });

  it("minimum stay is the larger of the rate plan's and any season the stay touches; maximum stay applies", async () => {
    const plan = await residence({ minNights: 3, maxNights: 10 });
    const season = await residence({ season: { start: "2031-10-20", end: "2031-11-05", minNights: 4 } });
    expect(await offered([plan.unitId], "2031-07-01", "2031-07-03")).toEqual([]);
    expect(await offered([plan.unitId], "2031-07-01", "2031-07-04")).toEqual([plan.unitId]);
    expect(await offered([plan.unitId], "2031-07-01", "2031-07-12")).toEqual([]);
    // Touches the season by one night: the season's minimum applies.
    expect(await offered([season.unitId], "2031-10-17", "2031-10-21")).toEqual([season.unitId]);
    expect(await offered([season.unitId], "2031-10-18", "2031-10-21")).toEqual([]);
    expect(await offered([season.unitId], "2031-11-05", "2031-11-07")).toEqual([season.unitId]);
  });
});

describe("homepage preview", () => {
  it("shows draft copy and the draft photo set; placeholders are visible (marked) only in preview", async () => {
    const r = await residence();
    // The live slot photo is from the Brand library: no fallback ever picks it, so seeing it means live rows leaked into the preview.
    const photo = (name: string, brand = false) =>
      db.photo.create({
        data: { unitId: brand ? null : r.unitId, originalKey: `test/${r.unitId}/${name}`, originalName: `${name}.jpg`, mimeType: "image/jpeg", bytes: 1, status: "READY", category: "ROOM", widths: [480, 960], width: 1600, height: 1067 },
      });
    const live = await photo("live", true);
    const draft = await photo("draft");

    const before = await db.homeChapter.findUnique({ where: { key: "ARRIVAL" } });
    const beforeSlots = await db.homeChapterPhoto.findMany({ where: { chapterKey: "ARRIVAL" } });
    try {
      await db.homeChapter.upsert({
        where: { key: "ARRIVAL" },
        update: { enabled: true, content: { headline: ["Live line"] }, draft: { headline: ["Draft line", "[Second line]"] }, photosDraft: true },
        create: { key: "ARRIVAL", content: { headline: ["Live line"] }, draft: { headline: ["Draft line", "[Second line]"] }, photosDraft: true },
      });
      await db.homeChapterPhoto.deleteMany({ where: { chapterKey: "ARRIVAL" } });
      await db.homeChapterPhoto.createMany({
        data: [
          { chapterKey: "ARRIVAL", slot: "hero", photoId: live.id, isDraft: false },
          { chapterKey: "ARRIVAL", slot: "hero", photoId: draft.id, isDraft: true },
        ],
      });

      const p = await getHomepagePreview();
      expect(p.arrival.headline).toEqual(["Draft line", "[Second line]"]);
      expect(p.arrival.hero?.id).toBe(draft.id);

      // Photo drafts that remove everything: the preview falls back, it doesn't show the live photo.
      await db.homeChapterPhoto.deleteMany({ where: { chapterKey: "ARRIVAL", isDraft: true } });
      const q = await getHomepagePreview();
      expect(q.arrival.hero?.id).not.toBe(live.id);
    } finally {
      await db.homeChapterPhoto.deleteMany({ where: { chapterKey: "ARRIVAL" } });
      if (beforeSlots.length) await db.homeChapterPhoto.createMany({ data: beforeSlots.map((x) => ({ ...x, meta: (x.meta ?? undefined) as object | undefined })) });
      if (before) {
        await db.homeChapter.update({
          where: { key: "ARRIVAL" },
          data: { enabled: before.enabled, content: before.content as object, draft: (before.draft as object) ?? undefined, photosDraft: before.photosDraft },
        });
      } else await db.homeChapter.delete({ where: { key: "ARRIVAL" } });
      await db.photo.delete({ where: { id: live.id } });
    }
  });
});
