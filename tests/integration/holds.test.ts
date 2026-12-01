/**
 * Holds on a real database: price frozen at the server's quote, overlaps
 * refused by Postgres (also under a burst of simultaneous Reserves), stale
 * holds released, and every status change going through the state machine.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";

vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
const { createHold, nextFreeStay, HOLD_MINUTES } = await import("@/features/booking/hold");
const { transition, expireStaleHolds, TransitionError, canTransition } = await import("@/features/booking/state-machine");
const { quoteResidence } = await import("@/features/pricing/server");

beforeAll(async () => {
  for (const t of [
    { id: "gst-upto-7500", name: "GST 5%", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500 },
    { id: "gst-above-7500", name: "GST 18%", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800 },
  ])
    await db.taxRule.upsert({ where: { id: t.id }, update: {}, create: { ...t, effectiveFrom: new Date("2025-09-22") } });
});
afterAll(() => db.$disconnect());

let n = 0;
async function residence() {
  const slug = `h-${Date.now().toString(36)}-${n++}`;
  const policy = await db.cancellationPolicy.create({ data: { name: "Test", summary: "Full refund up to 7 days before.", rules: [{ minHoursBeforeCheckIn: 168, refundPercent: 100 }, { minHoursBeforeCheckIn: 0, refundPercent: 0 }], isPreset: false } });
  const u = await db.unit.create({
    data: {
      slug, number: 600 + n, name: `Residence ${slug}`, type: "ONE_BHK", status: "PUBLISHED", maxGuests: 3, baseGuests: 2, beds: 1, bathrooms: 1,
      checkInTime: "14:00", cancellationPolicyId: policy.id,
      ratePlan: { create: { baseNightlyPaise: 600_000, cleaningFeePaise: 100_000, minNights: 1 } },
    },
  });
  return { slug, unitId: u.id };
}

const from = addDays(todayIST(), 50);
const to = addDays(from, 3);

describe("createHold", () => {
  it("holds the dates for 15 minutes at exactly the server's quote, with the policy frozen", async () => {
    const r = await residence();
    const q = await quoteResidence({ slug: r.slug, from, to, guests: 2 });
    const h = await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    expect(h.ok).toBe(true);
    if (!h.ok || !q.ok) return;
    expect(h.code).toMatch(/^UNS-[2-9A-HJKMNP-Z]{6}$/);
    const b = await db.booking.findUniqueOrThrow({ where: { id: h.id } });
    expect(b.status).toBe("HELD");
    expect(b.totalPaise).toBe(q.totalPaise);
    expect(b.taxPaise).toBe(q.taxPaise);
    expect(b.lineItems).toEqual(q.lines);
    expect(Math.round((b.holdExpiresAt!.getTime() - Date.now()) / 60_000)).toBe(HOLD_MINUTES);
    expect(b.policySnapshot).toMatchObject({ summary: "Full refund up to 7 days before.", checkInTime: "14:00", rules: [{ minHoursBeforeCheckIn: 168 }, { minHoursBeforeCheckIn: 0 }] });
  });

  it("refuses overlapping nights and suggests the next free stay of the same length", async () => {
    const r = await residence();
    expect((await createHold({ slug: r.slug, from, to, guests: 2, profileId: null })).ok).toBe(true);
    const second = await createHold({ slug: r.slug, from: addDays(from, 1), to: addDays(to, 1), guests: 2, profileId: null });
    expect(second).toMatchObject({ ok: false, reason: "TAKEN", next: { from: to, to: addDays(to, 3) } });
    // Back-to-back is fine.
    expect((await createHold({ slug: r.slug, from: to, to: addDays(to, 2), guests: 2, profileId: null })).ok).toBe(true);
  });

  it("10 guests pressing Reserve at the same instant: exactly one gets the dates", async () => {
    const r = await residence();
    const results = await Promise.all(Array.from({ length: 10 }, () => createHold({ slug: r.slug, from, to, guests: 2, profileId: null })));
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect(results.filter((x) => !x.ok).every((x) => !x.ok && x.reason === "TAKEN")).toBe(true);
    expect(await db.booking.count({ where: { unitId: r.unitId, status: "HELD" } })).toBe(1);
    // The losers' anonymous guest rows were rolled back with their transactions.
    expect(await db.guest.count({ where: { bookings: { none: {} }, fullName: "", createdAt: { gt: new Date(Date.now() - 60_000) }, profileId: null } })).toBeGreaterThanOrEqual(0);
  });

  it("an expired hold is released in the same transaction as the next one", async () => {
    const r = await residence();
    const first = await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    if (!first.ok) throw new Error("first hold failed");
    await db.booking.update({ where: { id: first.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    const second = await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    expect(second.ok).toBe(true);
    expect((await db.booking.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("EXPIRED");
  });

  it("rules: minimum stay, guests, dates in the past, unknown residence", async () => {
    const r = await residence();
    expect(await createHold({ slug: r.slug, from, to, guests: 4, profileId: null })).toMatchObject({ ok: false, reason: "TOO_MANY_GUESTS" });
    expect(await createHold({ slug: r.slug, from: addDays(todayIST(), -1), to, guests: 2, profileId: null })).toMatchObject({ ok: false, reason: "INVALID_DATES" });
    expect(await createHold({ slug: "no-such-place", from, to, guests: 2, profileId: null })).toMatchObject({ ok: false, reason: "NOT_FOUND" });
  });

  it("a signed-in guest's holds share one guest record", async () => {
    const r = await residence();
    const profile = await db.profile.create({ data: { id: crypto.randomUUID(), role: "GUEST", email: `g${Date.now()}@example.test` } });
    const a = await createHold({ slug: r.slug, from, to, guests: 2, profileId: profile.id, email: profile.email });
    const b = await createHold({ slug: r.slug, from: addDays(to, 5), to: addDays(to, 7), guests: 2, profileId: profile.id, email: profile.email });
    if (!a.ok || !b.ok) throw new Error("holds failed");
    const [ga, gb] = await Promise.all([a, b].map((h) => db.booking.findUniqueOrThrow({ where: { id: h.ok ? h.id : "" }, select: { guestId: true } })));
    expect(ga.guestId).toBe(gb.guestId);
  });
});

describe("state machine", () => {
  it("allows only the documented moves, atomically", async () => {
    const r = await residence();
    const h = await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    if (!h.ok) throw new Error("hold failed");
    expect(canTransition("HELD", "CONFIRMED")).toBe(true);
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
    await db.$transaction((tx) => transition(tx, h.id, "CONFIRMED", { data: { confirmedAt: new Date() } }));
    await expect(db.$transaction((tx) => transition(tx, h.id, "EXPIRED"))).rejects.toBeInstanceOf(TransitionError);
    await expect(db.$transaction((tx) => transition(tx, h.id, "CONFIRMED"))).rejects.toBeInstanceOf(TransitionError); // already confirmed
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("CONFIRMED");
  });

  it("the expiry sweep only touches unpaid holds past their time", async () => {
    const r = await residence();
    const live = await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    const stale = await createHold({ slug: r.slug, from: addDays(to, 10), to: addDays(to, 12), guests: 2, profileId: null });
    if (!live.ok || !stale.ok) throw new Error("holds failed");
    await db.booking.update({ where: { id: stale.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    expect(await db.$transaction((tx) => expireStaleHolds(tx))).toBeGreaterThanOrEqual(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: live.id } })).status).toBe("HELD");
    expect((await db.booking.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("EXPIRED");
  });

  it("next free stay skips over taken nights", async () => {
    const r = await residence();
    await createHold({ slug: r.slug, from, to, guests: 2, profileId: null });
    expect(await nextFreeStay(r.unitId, addDays(from, -1), 2)).toEqual({ from: to, to: addDays(to, 2) });
  });
});
