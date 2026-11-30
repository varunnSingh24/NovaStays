import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { draftSchema, mergeDraft, remainingPlaceholders, type UnitDraft, type UnitFields } from "./editable";

type Tx = Prisma.TransactionClient;

export const unitEditInclude = {
  ratePlan: { include: { seasons: { orderBy: { startDate: "asc" } } } },
  amenities: { orderBy: { sortOrder: "asc" } },
  places: { orderBy: { sortOrder: "asc" } },
  cancellationPolicy: true,
} satisfies Prisma.UnitInclude;

export type UnitWithRelations = Prisma.UnitGetPayload<{ include: typeof unitEditInclude }>;

const num = (d: Prisma.Decimal | number | null) => (d == null ? null : Number(d));

/** Live values, in the same shape the editor and drafts use. */
export function liveFields(u: UnitWithRelations): UnitFields {
  const policy = u.cancellationPolicy;
  return {
    name: u.name,
    slug: u.slug,
    type: u.type,
    tagline: u.tagline,
    story: (u.story as UnitFields["story"]) ?? null,
    maxGuests: u.maxGuests,
    baseGuests: u.baseGuests,
    bedrooms: u.bedrooms,
    beds: u.beds,
    bathrooms: Number(u.bathrooms),
    areaSqft: u.areaSqft,
    floor: u.floor,
    view: u.view,
    signatureFeature: u.signatureFeature,
    specs: (u.specs as UnitFields["specs"]) ?? [],
    houseRules: (u.houseRules as UnitFields["houseRules"]) ?? [],
    checkInTime: u.checkInTime,
    checkOutTime: u.checkOutTime,
    cancellationPolicyId: policy?.isPreset ? policy.id : null,
    customCancellation:
      policy && !policy.isPreset
        ? { summary: policy.summary, rules: policy.rules as NonNullable<UnitFields["customCancellation"]>["rules"], refundsFees: policy.refundsFees }
        : null,
    addressLine: u.addressLine,
    lat: num(u.lat),
    lng: num(u.lng),
    places: u.places.map((p) => ({
      name: p.name,
      category: p.category,
      lat: Number(p.lat),
      lng: Number(p.lng),
      travelMinutes: p.travelMinutes,
      travelMode: p.travelMode === "walk" ? "walk" : "drive",
    })),
    amenities: u.amenities.map((a) => ({ amenityId: a.amenityId, note: a.note })),
    seoTitle: u.seoTitle,
    seoDescription: u.seoDescription,
    ogPhotoId: u.ogPhotoId,
  };
}

export function readDraft(u: { draft: Prisma.JsonValue }): UnitDraft {
  const parsed = draftSchema.safeParse(u.draft ?? {});
  return parsed.success ? parsed.data : {};
}

export async function loadUnit(id: string) {
  const unit = await db.unit.findUnique({ where: { id }, include: unitEditInclude });
  if (!unit) return null;
  const live = liveFields(unit);
  const draft = readDraft(unit);
  return { unit, live, draft, merged: mergeDraft(live, draft) };
}

const ACTIVE = ["HELD", "CONFIRMED", "CHECKED_IN"] as const;

/** Bookings that haven't finished yet: the ones an unpublish/archive/delete would affect. */
export function activeBookings(unitId: string, tx: Tx | typeof db = db) {
  const today = new Date(new Date().toISOString().slice(0, 10));
  return tx.booking.findMany({
    where: { unitId, status: { in: [...ACTIVE] }, checkOut: { gte: today } },
    orderBy: { checkIn: "asc" },
    select: { code: true, checkIn: true, checkOut: true, status: true, guest: { select: { fullName: true } } },
  });
}

export type ActiveBooking = Awaited<ReturnType<typeof activeBookings>>[number];

export async function publishFacts(unitId: string, tx: Tx | typeof db = db) {
  const [unit, readyPhotos, cover] = await Promise.all([
    tx.unit.findUniqueOrThrow({
      where: { id: unitId },
      select: { placeholderFields: true, maxGuests: true, baseGuests: true, ratePlan: { select: { baseNightlyPaise: true } } },
    }),
    tx.photo.count({ where: { unitId, status: "READY", deletedAt: null } }),
    tx.photo.count({ where: { unitId, status: "READY", deletedAt: null, isCover: true } }),
  ]);
  return {
    placeholderFields: unit.placeholderFields,
    baseNightlyPaise: unit.ratePlan?.baseNightlyPaise ?? 0,
    readyPhotos,
    hasCover: cover > 0,
    maxGuests: unit.maxGuests,
    baseGuests: unit.baseGuests,
  };
}

/**
 * Write a draft onto the live columns and relations, inside the caller's transaction.
 * Returns the old slug if it changed (the caller has already validated uniqueness).
 */
export async function applyDraft(tx: Tx, unit: UnitWithRelations, draft: UnitDraft) {
  const d = draft;
  const has = (k: keyof UnitFields) => Object.prototype.hasOwnProperty.call(d, k);

  let cancellationPolicyId: string | null | undefined;
  if (has("customCancellation") && d.customCancellation) {
    const id = `unit-${unit.id}-policy`;
    await tx.cancellationPolicy.upsert({
      where: { id },
      create: { id, name: `${d.name ?? unit.name} (custom)`, isPreset: false, ...d.customCancellation },
      update: { ...d.customCancellation },
    });
    cancellationPolicyId = id;
  } else if (has("cancellationPolicyId")) {
    cancellationPolicyId = d.cancellationPolicyId ?? null;
  }

  const scalars: Prisma.UnitUpdateInput = {};
  const copy = [
    "name", "slug", "type", "tagline", "maxGuests", "baseGuests", "bedrooms", "beds", "bathrooms", "areaSqft",
    "floor", "view", "signatureFeature", "checkInTime", "checkOutTime", "addressLine", "lat", "lng", "seoTitle", "seoDescription",
  ] as const;
  for (const k of copy) if (has(k)) (scalars as Record<string, unknown>)[k] = d[k];
  if (has("story")) scalars.story = (d.story ?? undefined) as Prisma.InputJsonValue | undefined;
  if (has("specs")) scalars.specs = d.specs as Prisma.InputJsonValue;
  if (has("houseRules")) scalars.houseRules = d.houseRules as Prisma.InputJsonValue;
  if (has("ogPhotoId")) scalars.ogPhoto = d.ogPhotoId ? { connect: { id: d.ogPhotoId } } : { disconnect: true };
  if (cancellationPolicyId !== undefined) {
    scalars.cancellationPolicy = cancellationPolicyId ? { connect: { id: cancellationPolicyId } } : { disconnect: true };
  }

  if (has("amenities")) {
    await tx.unitAmenity.deleteMany({ where: { unitId: unit.id } });
    await tx.unitAmenity.createMany({
      data: (d.amenities ?? []).map((a, i) => ({ unitId: unit.id, amenityId: a.amenityId, note: a.note ?? null, sortOrder: i })),
    });
  }
  if (has("places")) {
    await tx.place.deleteMany({ where: { unitId: unit.id } });
    await tx.place.createMany({ data: (d.places ?? []).map((p, i) => ({ ...p, unitId: unit.id, sortOrder: i })) });
  }

  const slugChanged = has("slug") && d.slug !== unit.slug;
  if (slugChanged) {
    // Old links keep working. A redirect that now points at its own unit is dropped.
    await tx.slugRedirect.deleteMany({ where: { fromSlug: d.slug! } });
    await tx.slugRedirect.upsert({
      where: { fromSlug: unit.slug },
      create: { fromSlug: unit.slug, unitId: unit.id },
      update: { unitId: unit.id },
    });
  }

  await tx.unit.update({
    where: { id: unit.id },
    data: {
      ...scalars,
      placeholderFields: remainingPlaceholders(unit.placeholderFields, d),
      draft: Prisma.DbNull,
      draftUpdatedAt: null,
    },
  });
  return slugChanged ? unit.slug : null;
}

/** Is this slug free for this unit (not another unit's slug or redirect)? */
export async function slugAvailable(slug: string, unitId: string, tx: Tx | typeof db = db) {
  const [taken, redirect] = await Promise.all([
    tx.unit.findFirst({ where: { slug, id: { not: unitId } }, select: { id: true } }),
    tx.slugRedirect.findUnique({ where: { fromSlug: slug }, select: { unitId: true } }),
  ]);
  return !taken && (!redirect || redirect.unitId === unitId);
}

/** Display numbers follow the admin's order (they label the homepage ribbon). */
export async function renumber(tx: Tx) {
  const units = await tx.unit.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  for (const [i, u] of units.entries()) await tx.unit.update({ where: { id: u.id }, data: { number: i + 1, sortOrder: i + 1 } });
}
