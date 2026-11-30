/**
 * Server-side quotes and the booking calendar on a real database: prices come
 * from the stored rate plan and tax rules, taken nights are refused, and the
 * calendar never reveals more than "taken".
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type pg from "pg";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";
import { insertBlock, insertBooking, pool } from "../support/db";

// The cached loaders tag their results for revalidation; outside Next that's a no-op.
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
const { mergeRanges, quoteResidence, residenceCalendar, unavailableNights } = await import("@/features/pricing/server");

let raw: pg.Pool;
beforeAll(async () => {
  raw = pool(4);
  // The standard slabs, in case this database wasn't seeded.
  for (const t of [
    { id: "gst-upto-7500", name: "GST 5%", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500 },
    { id: "gst-above-7500", name: "GST 18%", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800 },
  ])
    await db.taxRule.upsert({ where: { id: t.id }, update: {}, create: { ...t, effectiveFrom: new Date("2025-09-22") } });
});
afterAll(async () => {
  await raw.end();
  await db.$disconnect();
});

let n = 0;
async function residence(status: "PUBLISHED" | "HIDDEN" | "DRAFT" = "PUBLISHED") {
  const slug = `q-${Date.now().toString(36)}-${n++}`;
  const u = await db.unit.create({
    data: {
      slug, number: 700 + n, name: `Residence ${slug}`, type: "ONE_BHK", status, maxGuests: 3, baseGuests: 2, beds: 1, bathrooms: 1,
      ratePlan: { create: { baseNightlyPaise: 600_000, weekendNightlyPaise: 900_000, cleaningFeePaise: 100_000, extraGuestPaise: 50_000, minNights: 2 } },
    },
  });
  const guest = await db.guest.create({ data: { fullName: "Test guest" } });
  return { slug, unitId: u.id, guestId: guest.id };
}

// A Monday about two months out, so weekdays are predictable.
const start = (() => {
  let d = addDays(todayIST(), 60);
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  return d;
})();

describe("quoteResidence", () => {
  it("prices from the stored plan and tax rules", async () => {
    const r = await residence();
    // Mon + Tue nights × ₹6,000, 3 guests (1 extra × 2 nights × ₹500), cleaning ₹1,000.
    // All 5%: (12,000 + 1,000 + 1,000) × 2.5% = ₹350 + ₹350 → total ₹14,700.
    const q = await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 2), guests: 3 });
    expect(q).toMatchObject({ ok: true, nights: 2, accommodationPaise: 1_200_000, feesPaise: 200_000, taxPaise: 70_000, totalPaise: 1_470_000 });
  });

  it("refuses taken nights, but allows checking in on a check-out day", async () => {
    const r = await residence();
    await insertBooking(raw, { ...r, checkIn: addDays(start, 2), checkOut: addDays(start, 4), status: "CONFIRMED" });
    expect(await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 3), guests: 2 })).toMatchObject({ ok: false, reason: "UNAVAILABLE" });
    expect((await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 2), guests: 2 })).ok).toBe(true);
    expect((await quoteResidence({ slug: r.slug, from: addDays(start, 4), to: addDays(start, 6), guests: 2 })).ok).toBe(true);
  });

  it("an owner block refuses the dates too", async () => {
    const r = await residence();
    await insertBlock(raw, { unitId: r.unitId, startDate: addDays(start, 1), endDate: addDays(start, 2) });
    expect(await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 3), guests: 2 })).toMatchObject({ ok: false, reason: "UNAVAILABLE" });
  });

  it("the plan's rules apply: minimum stay, guests", async () => {
    const r = await residence();
    expect(await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 1), guests: 2 })).toMatchObject({ ok: false, reason: "MIN_NIGHTS", minNights: 2 });
    expect(await quoteResidence({ slug: r.slug, from: start, to: addDays(start, 2), guests: 4 })).toMatchObject({ ok: false, reason: "TOO_MANY_GUESTS" });
  });

  it("hidden residences can be priced by link; drafts and the past can't", async () => {
    const hidden = await residence("HIDDEN");
    const draft = await residence("DRAFT");
    expect((await quoteResidence({ slug: hidden.slug, from: start, to: addDays(start, 2), guests: 2 })).ok).toBe(true);
    expect(await quoteResidence({ slug: draft.slug, from: start, to: addDays(start, 2), guests: 2 })).toMatchObject({ ok: false, reason: "NOT_FOUND" });
    expect(await quoteResidence({ slug: hidden.slug, from: addDays(todayIST(), -2), to: todayIST(), guests: 2 })).toMatchObject({ ok: false, reason: "PAST" });
  });
});

describe("booking calendar", () => {
  it("lists taken nights merged, ignoring expired holds and cancellations, with no other detail", async () => {
    const r = await residence();
    await insertBooking(raw, { ...r, checkIn: addDays(start, 0), checkOut: addDays(start, 2), status: "CONFIRMED" });
    await insertBlock(raw, { unitId: r.unitId, startDate: addDays(start, 2), endDate: addDays(start, 3) });
    await insertBooking(raw, { ...r, checkIn: addDays(start, 5), checkOut: addDays(start, 6), status: "HELD", holdExpiresAt: new Date(Date.now() + 600_000).toISOString() });
    await insertBooking(raw, { ...r, checkIn: addDays(start, 8), checkOut: addDays(start, 9), status: "HELD", holdExpiresAt: new Date(Date.now() - 60_000).toISOString() });
    await insertBooking(raw, { ...r, checkIn: addDays(start, 10), checkOut: addDays(start, 12), status: "CANCELLED" });

    const cal = await residenceCalendar(r.slug);
    expect(cal?.unavailable).toEqual([
      { from: addDays(start, 0), to: addDays(start, 3) }, // booking + touching block, merged
      { from: addDays(start, 5), to: addDays(start, 6) }, // live hold
    ]);
    expect(Object.keys(cal!.unavailable[0])).toEqual(["from", "to"]);
    expect(cal).toMatchObject({ minNights: 2, maxGuests: 3 });
    expect(await unavailableNights(r.unitId, addDays(start, 3), addDays(start, 5))).toEqual([]);
  });

  it("merges ranges", () => {
    expect(mergeRanges([{ from: "2027-01-05", to: "2027-01-07" }, { from: "2027-01-01", to: "2027-01-03" }, { from: "2027-01-03", to: "2027-01-04" }])).toEqual([
      { from: "2027-01-01", to: "2027-01-04" },
      { from: "2027-01-05", to: "2027-01-07" },
    ]);
  });
});
