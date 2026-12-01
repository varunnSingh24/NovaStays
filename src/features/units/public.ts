import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { liveFields, readDraft, unitEditInclude } from "./data";
import { mergeDraft } from "./editable";
import type { UnitFields } from "./editable";

/**
 * What a property page needs, as plain serialisable data. Shared by the cached
 * public read and the uncached preview read, so a preview looks exactly like the real page.
 */
const include = {
  ...unitEditInclude,
  amenities: { orderBy: { sortOrder: "asc" }, include: { amenity: true } },
  photos: {
    where: { deletedAt: null, status: "READY" },
    orderBy: [{ isCover: "desc" }, { category: "asc" }, { sortOrder: "asc" }],
    select: {
      id: true, variantVersion: true, widths: true, width: true, height: true, blurDataUrl: true, dominantColor: true,
      focalX: true, focalY: true, category: true, roomLabel: true, timeOfDay: true, altText: true, caption: true, isCover: true,
    },
  },
} satisfies Prisma.UnitInclude;

type Row = Prisma.UnitGetPayload<{ include: typeof include }>;

export type RefundRule = { minHoursBeforeCheckIn: number; refundPercent: number };

/** Business-wide defaults a property falls back on (times, cancellation policy). */
export async function siteDefaults() {
  const s = await db.settings.findUnique({
    where: { id: 1 },
    select: { defaultCheckInTime: true, defaultCheckOutTime: true, placeholderFields: true, defaultCancellationId: true },
  });
  const timesKnown = !s?.placeholderFields.includes("checkInOut");
  const policyKnown = s?.defaultCancellationId && !s.placeholderFields.includes("defaultCancellation");
  const cancellation = policyKnown
    ? await db.cancellationPolicy.findUnique({ where: { id: s.defaultCancellationId! }, select: { summary: true, rules: true, refundsFees: true } })
    : null;
  return {
    checkIn: timesKnown ? (s?.defaultCheckInTime ?? null) : null,
    checkOut: timesKnown ? (s?.defaultCheckOutTime ?? null) : null,
    cancellation,
  };
}
type Defaults = Awaited<ReturnType<typeof siteDefaults>>;

function toView(u: Row, fields: UnitFields, defaults: Defaults) {
  const names = new Map(u.amenities.map((a) => [a.amenityId, a.amenity]));
  // The policy that applies: the unit's own rules, else its preset, else the business default.
  const policy = fields.customCancellation ?? u.cancellationPolicy ?? defaults.cancellation;
  return {
    id: u.id,
    number: u.number,
    status: u.status,
    ...fields,
    /** Fields still flagged "Needs info": hidden on the public page, marked in preview. */
    placeholderFields: u.placeholderFields,
    amenityList: fields.amenities.map((a) => ({ name: names.get(a.amenityId)?.name ?? "", group: names.get(a.amenityId)?.group ?? "", note: a.note ?? null })).filter((a) => a.name),
    cancellationSummary: policy?.summary ?? null,
    cancellationRules: ((policy?.rules as RefundRule[] | undefined) ?? []).slice().sort((a, b) => b.minHoursBeforeCheckIn - a.minHoursBeforeCheckIn),
    cancellationRefundsFees: policy?.refundsFees ?? true,
    checkInFrom: fields.checkInTime ?? defaults.checkIn,
    checkOutBy: fields.checkOutTime ?? defaults.checkOut,
    fromNightlyPaise: u.ratePlan?.baseNightlyPaise ?? 0,
    minNights: u.ratePlan?.minNights ?? 1,
    photos: u.photos,
  };
}

export type ResidenceView = ReturnType<typeof toView>;

/** Published or Hidden (bookable by link) properties. Cached until an admin change revalidates it. */
export async function getPublicResidence(slug: string): Promise<ResidenceView | null> {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const [u, defaults] = await Promise.all([db.unit.findFirst({ where: { slug, deletedAt: null, status: { in: ["PUBLISHED", "HIDDEN"] } }, include }), siteDefaults()]);
  if (!u) return null;
  cacheTag(`unit:${u.id}`, "settings");
  return toView(u, liveFields(u), defaults);
}

/** Old slug → current slug, for 301s after a rename. */
export async function resolveSlugRedirect(slug: string): Promise<string | null> {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const r = await db.slugRedirect.findUnique({ where: { fromSlug: slug }, include: { unit: { select: { slug: true, deletedAt: true } } } });
  return r && !r.unit.deletedAt ? r.unit.slug : null;
}

/** Draft-mode preview: any status, draft merged over live. Never cached. */
export async function getPreviewResidence(slug: string): Promise<ResidenceView | null> {
  const u = await db.unit.findFirst({
    where: { deletedAt: null, OR: [{ slug }, { draft: { path: ["slug"], equals: slug } }] },
    include,
  });
  if (!u) return null;
  return toView(u, mergeDraft(liveFields(u), readDraft(u)), await siteDefaults());
}

/** The other published residences, for the "Other residences" carousel. Cached with the units. */
export async function getOtherResidences(excludeId: string) {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const units = await db.unit.findMany({
    where: { status: "PUBLISHED", deletedAt: null, id: { not: excludeId } },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true, slug: true, name: true, number: true, type: true, maxGuests: true,
      ratePlan: { select: { baseNightlyPaise: true } },
      photos: { where: { deletedAt: null, status: "READY" }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: include.photos.select },
    },
  });
  return units.map((u) => ({ id: u.id, slug: u.slug, name: u.name, number: u.number, type: u.type, maxGuests: u.maxGuests, fromNightlyPaise: u.ratePlan?.baseNightlyPaise ?? 0, cover: u.photos[0] ?? null }));
}
export type OtherResidence = Awaited<ReturnType<typeof getOtherResidences>>[number];

/**
 * The cancellation policy and check-in time a booking is held to, frozen into
 * Booking.policySnapshot at hold time (later policy edits don't change it).
 */
export async function bookingPolicy(unitId: string) {
  const [u, defaults] = await Promise.all([
    db.unit.findUniqueOrThrow({ where: { id: unitId }, select: { checkInTime: true, checkOutTime: true, cancellationPolicy: { select: { name: true, summary: true, rules: true, refundsFees: true } }} }),
    siteDefaults(),
  ]);
  const policy = u.cancellationPolicy ?? defaults.cancellation;
  return {
    name: (policy && "name" in policy ? policy.name : null) ?? "Default",
    summary: policy?.summary ?? null,
    rules: ((policy?.rules as RefundRule[] | undefined) ?? []).slice().sort((a, b) => b.minHoursBeforeCheckIn - a.minHoursBeforeCheckIn),
    refundsFees: policy?.refundsFees ?? true,
    checkInTime: u.checkInTime ?? defaults.checkIn ?? "14:00",
    checkOutTime: u.checkOutTime ?? defaults.checkOut ?? "11:00",
  };
}
export type BookingPolicy = Awaited<ReturnType<typeof bookingPolicy>>;
