/**
 * What an admin can edit on a property, how drafts merge over live data, and
 * what must be true before a property can be published. Pure: no I/O.
 */
import { z } from "zod";

export const UNIT_TYPES = ["STUDIO", "ONE_BHK", "TWO_BHK", "THREE_BHK", "PENTHOUSE", "OTHER"] as const;
export const UNIT_TYPE_LABEL: Record<(typeof UNIT_TYPES)[number], string> = {
  STUDIO: "Studio",
  ONE_BHK: "1 BHK",
  TWO_BHK: "2 BHK",
  THREE_BHK: "3 BHK",
  PENTHOUSE: "Penthouse",
  OTHER: "Other",
};
export const PLACE_CATEGORIES = ["AIRPORT", "RAIL", "BUSINESS", "CAFE", "DINING", "HOSPITAL", "LANDMARK", "OTHER"] as const;

const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, e.g. 14:00")
  .nullable();

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and single hyphens only")
  .min(2)
  .max(80);

export const refundRuleSchema = z.object({
  minHoursBeforeCheckIn: z.number().int().min(0).max(24 * 365),
  refundPercent: z.number().int().min(0).max(100),
});

/** Every draftable field. Drafts store a partial of this. */
export const unitFieldsSchema = z.object({
  name: text(80).min(2, "At least 2 characters"),
  slug: slugSchema,
  type: z.enum(UNIT_TYPES),
  tagline: optText(160),
  story: z.object({ type: z.literal("doc") }).passthrough().nullable(),
  maxGuests: z.number().int().min(1).max(20),
  baseGuests: z.number().int().min(1).max(20),
  bedrooms: z.number().int().min(0).max(10),
  beds: z.number().int().min(1).max(20),
  bathrooms: z.number().min(0).max(10).multipleOf(0.5, "Whole or half baths"),
  areaSqft: z.number().int().min(100).max(50_000).nullable(),
  floor: optText(40),
  view: optText(80),
  signatureFeature: optText(160),
  specs: z
    .array(z.object({ label: text(40).min(1), value: z.number(), unit: optText(12).optional(), prefix: optText(12).optional() }))
    .max(12),
  houseRules: z.array(z.object({ title: text(60).min(1), body: text(600) })).max(20),
  checkInTime: time,
  checkOutTime: time,
  cancellationPolicyId: z.string().nullable(),
  customCancellation: z
    .object({ summary: text(240).min(1), rules: z.array(refundRuleSchema).min(1).max(6), refundsFees: z.boolean() })
    .nullable(),
  addressLine: optText(240),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  places: z
    .array(
      z.object({
        name: text(80).min(1),
        category: z.enum(PLACE_CATEGORIES),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        travelMinutes: z.number().int().min(0).max(600),
        travelMode: z.enum(["drive", "walk"]),
      }),
    )
    .max(30),
  amenities: z.array(z.object({ amenityId: z.string(), note: optText(80).optional() })).max(100),
  seoTitle: optText(70),
  seoDescription: optText(170),
  ogPhotoId: z.string().nullable(),
});

export type UnitFields = z.infer<typeof unitFieldsSchema>;
export type UnitDraft = Partial<UnitFields>;
export const draftSchema = unitFieldsSchema.partial();

export const TAB_FIELDS = {
  basics: [
    "name", "slug", "type", "tagline", "story", "maxGuests", "baseGuests", "bedrooms", "beds",
    "bathrooms", "areaSqft", "floor", "view", "signatureFeature", "specs",
  ],
  amenities: ["amenities"],
  rules: ["houseRules", "checkInTime", "checkOutTime", "cancellationPolicyId", "customCancellation"],
  location: ["addressLine", "lat", "lng", "places"],
  seo: ["seoTitle", "seoDescription", "ogPhotoId"],
} as const satisfies Record<string, readonly (keyof UnitFields)[]>;
export type DraftTab = keyof typeof TAB_FIELDS;

/** Which "Needs info" flag each field clears once an admin has set it. */
const PLACEHOLDER_FOR: Partial<Record<keyof UnitFields, string>> = {
  name: "name",
  type: "type",
  maxGuests: "maxGuests",
  bedrooms: "bedrooms",
  beds: "beds",
  bathrooms: "bathrooms",
  areaSqft: "areaSqft",
  floor: "floor",
  view: "view",
  signatureFeature: "signatureFeature",
  tagline: "tagline",
  story: "story",
  specs: "specs",
  houseRules: "houseRules",
  addressLine: "location",
  lat: "location",
  lng: "location",
};

/** Placeholder flags left after applying a draft. A field only counts once it has a real value. */
export function remainingPlaceholders(current: string[], draft: UnitDraft): string[] {
  const cleared = new Set<string>();
  for (const [field, value] of Object.entries(draft) as [keyof UnitFields, unknown][]) {
    const key = PLACEHOLDER_FOR[field];
    const filled = value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);
    if (key && filled) cleared.add(key);
  }
  // Location needs both a pin and an address.
  if (cleared.has("location") && (draft.lat == null || draft.lng == null || !draft.addressLine)) cleared.delete("location");
  return current.filter((k) => !cleared.has(k));
}

/**
 * Keep only the fields that differ from live, so a draft that returns to live
 * disappears. One exception: a field still flagged "Needs info" is kept even when
 * its value matches (e.g. the real flat does have 1 bed, like the placeholder),
 * because saving it is what confirms it.
 */
export function diffDraft(live: UnitFields, draft: UnitDraft, pendingPlaceholders: string[] = []): UnitDraft {
  const out: UnitDraft = {};
  for (const [k, v] of Object.entries(draft) as [keyof UnitFields, unknown][]) {
    const confirming = PLACEHOLDER_FOR[k] !== undefined && pendingPlaceholders.includes(PLACEHOLDER_FOR[k]!);
    if (confirming || JSON.stringify(v) !== JSON.stringify(live[k])) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function mergeDraft(live: UnitFields, draft: UnitDraft | null | undefined): UnitFields {
  return { ...live, ...(draft ?? {}) };
}

export const CRITICAL_PLACEHOLDERS = ["name", "type", "maxGuests", "beds", "bathrooms"] as const;

export type PublishCheck = {
  placeholderFields: string[];
  baseNightlyPaise: number;
  readyPhotos: number;
  hasCover: boolean;
  maxGuests: number;
  baseGuests: number;
};

/** Reasons a property can't go live (Published or Hidden-but-bookable). Empty = OK. */
export function publishBlockers(c: PublishCheck): string[] {
  const out: string[] = [];
  const labels: Record<string, string> = { name: "name", type: "type", maxGuests: "max guests", beds: "beds", bathrooms: "bathrooms" };
  const missing = CRITICAL_PLACEHOLDERS.filter((k) => c.placeholderFields.includes(k)).map((k) => labels[k]);
  if (missing.length) out.push(`Confirm the ${missing.join(", ")}.`);
  if (c.baseNightlyPaise <= 0) out.push("Set a nightly rate in Pricing.");
  if (c.readyPhotos === 0) out.push("Add at least one photo.");
  else if (!c.hasCover) out.push("Choose a cover photo.");
  if (c.baseGuests > c.maxGuests) out.push("Guests included in the rate can't exceed max guests.");
  return out;
}

export function slugify(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "residence"
  );
}
