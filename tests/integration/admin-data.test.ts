/**
 * Admin data layer on a real database: applying drafts, slug redirects,
 * publish facts, and the 30-day Trash purge (with in-memory storage).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyDraft, liveFields, loadUnit, publishFacts, slugAvailable, unitEditInclude } from "@/features/units/data";
import { purgeExpiredTrash } from "@/features/trash/purge";
import { db } from "@/lib/db";
import { __setStorage } from "@/lib/storage";
import { MemoryStorage } from "@/lib/storage/memory";

const storage = new MemoryStorage();
beforeAll(() => __setStorage(storage));
afterAll(async () => {
  __setStorage(undefined);
  await db.$disconnect();
});

let n = 0;
async function unit(extra: Record<string, unknown> = {}) {
  const slug = `t-${Date.now().toString(36)}-${n++}`;
  return db.unit.create({
    data: {
      slug, number: 50 + n, name: `Unit ${slug}`, type: "OTHER", maxGuests: 2, beds: 1, bathrooms: 1,
      placeholderFields: ["name", "type", "beds", "view", "location", "rates"],
      ratePlan: { create: { baseNightlyPaise: 0 } },
      ...extra,
    },
  });
}

describe("applying a draft", () => {
  it("writes fields and relations, clears the right flags, and empties the draft", async () => {
    const u = await unit();
    const amenity = await db.amenity.create({ data: { name: `Test amenity ${u.slug}`, group: "Test" } });
    const full = await db.unit.findUniqueOrThrow({ where: { id: u.id }, include: unitEditInclude });
    await db.$transaction((tx) =>
      applyDraft(tx, full, {
        name: "The Atelier",
        type: "ONE_BHK",
        view: "Garden",
        bathrooms: 1.5,
        amenities: [{ amenityId: amenity.id, note: "Nespresso" }],
        places: [{ name: "Airport", category: "AIRPORT", lat: 13.2, lng: 77.7, travelMinutes: 42, travelMode: "drive" }],
        customCancellation: { summary: "Full refund up to 3 days before.", rules: [{ minHoursBeforeCheckIn: 72, refundPercent: 100 }], refundsFees: true },
      }),
    );
    const after = await loadUnit(u.id);
    expect(after!.unit).toMatchObject({ name: "The Atelier", type: "ONE_BHK", view: "Garden", draft: null });
    expect(after!.live.bathrooms).toBe(1.5);
    expect(after!.unit.placeholderFields).toEqual(["beds", "location", "rates"]);
    expect(after!.live.amenities).toEqual([{ amenityId: amenity.id, note: "Nespresso" }]);
    expect(after!.live.places[0]).toMatchObject({ name: "Airport", travelMinutes: 42, lat: 13.2 });
    expect(after!.live.customCancellation).toMatchObject({ summary: "Full refund up to 3 days before." });
    expect(after!.live.cancellationPolicyId).toBeNull(); // custom, not a preset
  });

  it("renaming keeps the old address as a redirect, and the old slug can't be taken by another unit", async () => {
    const u = await unit();
    const full = await db.unit.findUniqueOrThrow({ where: { id: u.id }, include: unitEditInclude });
    const old = await db.$transaction((tx) => applyDraft(tx, full, { slug: `${u.slug}-new` }));
    expect(old).toBe(u.slug);
    expect(await db.slugRedirect.findUnique({ where: { fromSlug: u.slug } })).toMatchObject({ unitId: u.id });
    expect(await slugAvailable(u.slug, "someone-else")).toBe(false);
    expect(await slugAvailable(u.slug, u.id)).toBe(true); // it may take its old address back

    // Taking it back removes the redirect, so nothing points at itself.
    const again = await db.unit.findUniqueOrThrow({ where: { id: u.id }, include: unitEditInclude });
    await db.$transaction((tx) => applyDraft(tx, again, { slug: u.slug }));
    expect(await db.slugRedirect.findUnique({ where: { fromSlug: u.slug } })).toBeNull();
    expect(await db.slugRedirect.findUnique({ where: { fromSlug: `${u.slug}-new` } })).toMatchObject({ unitId: u.id });
  });

  it("publish facts reflect photos and prices", async () => {
    const u = await unit();
    expect(await publishFacts(u.id)).toMatchObject({ readyPhotos: 0, hasCover: false, baseNightlyPaise: 0 });
    await db.photo.create({ data: { unitId: u.id, originalKey: `k-${u.id}`, originalName: "a.jpg", mimeType: "image/jpeg", bytes: 1, category: "HERO", status: "READY", isCover: true } });
    await db.ratePlan.update({ where: { unitId: u.id }, data: { baseNightlyPaise: 1_850_000 } });
    expect(await publishFacts(u.id)).toMatchObject({ readyPhotos: 1, hasCover: true, baseNightlyPaise: 1_850_000 });
  });

  it("liveFields round-trips through the editor shape", async () => {
    const u = await unit({ lat: 12.971599, lng: 77.594563 });
    const full = await db.unit.findUniqueOrThrow({ where: { id: u.id }, include: unitEditInclude });
    expect(liveFields(full)).toMatchObject({ lat: 12.971599, lng: 77.594563, specs: [], houseRules: [] });
  });
});

describe("Trash purge after 30 days", () => {
  const old = new Date(Date.now() - 31 * 864e5);

  async function photoWithFiles(unitId: string | null, deletedAt: Date | null) {
    const p = await db.photo.create({ data: { unitId, originalKey: `x-${Math.random()}`, originalName: "p.jpg", mimeType: "image/jpeg", bytes: 1, category: "ROOM", status: "READY", deletedAt } });
    await db.photo.update({ where: { id: p.id }, data: { originalKey: `${p.id}/original-0.jpg` } });
    await storage.put("originals", `${p.id}/original-0.jpg`, Buffer.from("o"), { contentType: "image/jpeg" });
    await storage.put("photos", `${p.id}/v1/480.webp`, Buffer.from("v"), { contentType: "image/webp" });
    return p.id;
  }

  it("removes expired photos and properties with their files, and keeps anything recent or with bookings", async () => {
    const keepUnit = await unit();
    const expiredPhoto = await photoWithFiles(keepUnit.id, old);
    const recentPhoto = await photoWithFiles(keepUnit.id, new Date());

    const goneUnit = await unit({ deletedAt: old });
    const goneUnitPhoto = await photoWithFiles(goneUnit.id, null);

    const bookedUnit = await unit({ deletedAt: old });
    const guest = await db.guest.create({ data: { fullName: "G" } });
    await db.booking.create({
      data: { code: `B-${bookedUnit.id}`, unitId: bookedUnit.id, guestId: guest.id, status: "COMPLETED", checkIn: new Date("2026-01-01"), checkOut: new Date("2026-01-03"),
        adults: 2, lineItems: [], subtotalPaise: 1, taxPaise: 0, totalPaise: 1, policySnapshot: {} },
    });

    const result = await purgeExpiredTrash();
    expect(result.photos).toBeGreaterThanOrEqual(1);
    expect(result.units).toBeGreaterThanOrEqual(1);
    expect(result.keptForBookings).toBeGreaterThanOrEqual(1);

    expect(await db.photo.findUnique({ where: { id: expiredPhoto } })).toBeNull();
    expect(storage.objects.has(`originals/${expiredPhoto}/original-0.jpg`)).toBe(false);
    expect(storage.objects.has(`photos/${expiredPhoto}/v1/480.webp`)).toBe(false);

    expect(await db.photo.findUnique({ where: { id: recentPhoto } })).not.toBeNull();
    expect(storage.objects.has(`originals/${recentPhoto}/original-0.jpg`)).toBe(true);

    expect(await db.unit.findUnique({ where: { id: goneUnit.id } })).toBeNull();
    expect(storage.objects.has(`originals/${goneUnitPhoto}/original-0.jpg`)).toBe(false);

    expect(await db.unit.findUnique({ where: { id: bookedUnit.id } })).not.toBeNull(); // booking records are kept
  });
});
