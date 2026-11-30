import { describe, expect, it } from "vitest";
import { photoHealth, suggestAlt } from "@/features/photos/meta";
import { diffDraft, draftSchema, mergeDraft, publishBlockers, remainingPlaceholders, slugify, type UnitFields } from "@/features/units/editable";
import { parseMapLink } from "@/features/units/map-link";
import { pricingSchema } from "@/features/units/pricing";

const live: UnitFields = {
  name: "Residence 01", slug: "residence-01", type: "OTHER", tagline: null, story: null, maxGuests: 2, baseGuests: 2, bedrooms: 1,
  beds: 1, bathrooms: 1, areaSqft: null, floor: null, view: null, signatureFeature: null, specs: [], houseRules: [],
  checkInTime: null, checkOutTime: null, cancellationPolicyId: null, customCancellation: null, addressLine: null, lat: null,
  lng: null, places: [], amenities: [], seoTitle: null, seoDescription: null, ogPhotoId: null,
};

describe("drafts", () => {
  it("keeps only fields that differ from live, so undoing an edit clears it", () => {
    expect(diffDraft(live, { name: "The Atelier", maxGuests: 2 })).toEqual({ name: "The Atelier" });
    expect(diffDraft(live, { name: "Residence 01" })).toEqual({});
    expect(diffDraft(live, { specs: [] })).toEqual({});
  });

  it("keeps a value that matches live when saving it confirms a Needs-info flag", () => {
    expect(diffDraft(live, { beds: 1, maxGuests: 2 }, ["beds"])).toEqual({ beds: 1 });
    expect(remainingPlaceholders(["beds", "view"], diffDraft(live, { beds: 1 }, ["beds"]))).toEqual(["view"]);
  });

  it("merges a draft over live values", () => {
    expect(mergeDraft(live, { name: "The Atelier" })).toMatchObject({ name: "The Atelier", slug: "residence-01" });
    expect(mergeDraft(live, null)).toEqual(live);
  });

  it("validates draft fields and normalises empty strings to null", () => {
    expect(draftSchema.parse({ tagline: "  " })).toEqual({ tagline: null });
    expect(draftSchema.safeParse({ slug: "Bad Slug!" }).success).toBe(false);
    expect(draftSchema.safeParse({ bathrooms: 1.5 }).success).toBe(true);
    expect(draftSchema.safeParse({ bathrooms: 1.25 }).success).toBe(false);
    expect(draftSchema.safeParse({ checkInTime: "25:00" }).success).toBe(false);
    expect(draftSchema.safeParse({ story: { type: "doc", content: [] } }).success).toBe(true);
    expect(draftSchema.safeParse({ story: { type: "script" } }).success).toBe(false);
  });
});

describe("needs-info flags", () => {
  const flags = ["name", "type", "maxGuests", "view", "location", "rates"];

  it("clears a flag once the field has a real value", () => {
    expect(remainingPlaceholders(flags, { name: "The Atelier", view: "Garden" })).toEqual(["type", "maxGuests", "location", "rates"]);
  });

  it("doesn't clear a flag for an empty value", () => {
    expect(remainingPlaceholders(flags, { view: null })).toEqual(flags);
  });

  it("only clears location once the address AND the pin are set", () => {
    expect(remainingPlaceholders(["location"], { lat: 12.9, lng: 77.6 })).toEqual(["location"]);
    expect(remainingPlaceholders(["location"], { lat: 12.9, lng: 77.6, addressLine: "12 Lavelle Road" })).toEqual([]);
  });
});

describe("publish rules", () => {
  const ok = { placeholderFields: [], baseNightlyPaise: 1_850_000, readyPhotos: 10, hasCover: true, maxGuests: 4, baseGuests: 2 };

  it("passes a complete property", () => expect(publishBlockers(ok)).toEqual([]));

  it("names exactly what's missing", () => {
    expect(publishBlockers({ ...ok, placeholderFields: ["name", "beds", "view"] })).toEqual(["Confirm the name, beds."]);
    expect(publishBlockers({ ...ok, baseNightlyPaise: 0 })).toEqual(["Set a nightly rate in Pricing."]);
    expect(publishBlockers({ ...ok, readyPhotos: 0, hasCover: false })).toEqual(["Add at least one photo."]);
    expect(publishBlockers({ ...ok, hasCover: false })).toEqual(["Choose a cover photo."]);
    expect(publishBlockers({ ...ok, baseGuests: 6 })).toEqual(["Guests included in the rate can't exceed max guests."]);
  });

  it("blocks the freshly seeded placeholder units", () => {
    const seeded = { placeholderFields: ["name", "type", "maxGuests", "beds", "bathrooms", "rates"], baseNightlyPaise: 0, readyPhotos: 0, hasCover: false, maxGuests: 2, baseGuests: 2 };
    expect(publishBlockers(seeded)).toHaveLength(3);
  });
});

describe("slugify", () => {
  it("makes readable web addresses", () => {
    expect(slugify("The Atelier")).toBe("the-atelier");
    expect(slugify("Café Studio & Terrace")).toBe("cafe-studio-and-terrace");
    expect(slugify("  ---  ")).toBe("residence");
  });
});

describe("parseMapLink", () => {
  it("reads the common Google Maps formats", () => {
    expect(parseMapLink("https://www.google.com/maps/place/Foo/@12.9715987,77.5945627,17z/data=!3m1")).toEqual({ lat: 12.971599, lng: 77.594563 });
    expect(parseMapLink("https://www.google.com/maps/place/X/@12.9,77.5,15z/data=!3d12.9716!4d77.5946")).toEqual({ lat: 12.9716, lng: 77.5946 });
    expect(parseMapLink("https://maps.google.com/?q=19.0760,72.8777")).toEqual({ lat: 19.076, lng: 72.8777 });
    expect(parseMapLink("28.6139, 77.2090")).toEqual({ lat: 28.6139, lng: 77.209 });
  });
  it("refuses links without coordinates", () => {
    expect(parseMapLink("https://maps.app.goo.gl/AbCdEf")).toBeNull();
    expect(parseMapLink("200, 300")).toBeNull();
  });
});

describe("pricing form", () => {
  const base = { baseNightly: 18500, weekendNightly: 22000, weekendNights: [5, 6], minNights: 2, maxNights: null, cleaningFee: 1500, extraGuest: 2000, deposit: 0, seasons: [] };
  it("accepts a sensible plan", () => expect(pricingSchema.safeParse(base).success).toBe(true));
  it("rejects a season that ends before it starts, or sets nothing", () => {
    const bad = (s: object) => pricingSchema.safeParse({ ...base, seasons: [{ name: "X", startDate: "2027-01-10", endDate: "2027-01-12", nightly: 1, weekendNightly: null, minNights: null, priority: 0, ...s }] });
    expect(bad({ endDate: "2027-01-09" }).success).toBe(false);
    expect(bad({ nightly: null }).success).toBe(false);
    expect(bad({}).success).toBe(true);
  });
  it("rejects a max stay shorter than the min stay", () => expect(pricingSchema.safeParse({ ...base, maxNights: 1 }).success).toBe(false));
});

describe("alt text suggestions", () => {
  it("describes what we know, nothing more", () => {
    expect(suggestAlt({ category: "ROOM", roomLabel: "Bedroom 1", timeOfDay: "GOLDEN", caption: null }, "The Atelier")).toBe(
      "The bedroom 1 at The Atelier at golden hour",
    );
    expect(suggestAlt({ category: "DETAIL", roomLabel: "Bathroom", timeOfDay: null, caption: "Statuario marble" }, "The Atelier")).toBe(
      "Detail of the bathroom at The Atelier: Statuario marble",
    );
    expect(suggestAlt({ category: "BRAND", roomLabel: "The building at dusk", timeOfDay: null, caption: null }, null)).toBe("The building at dusk");
  });
});

describe("photo checklist", () => {
  const p = (o: Partial<Parameters<typeof photoHealth>[0][number]> = {}) => ({ status: "READY", category: "ROOM" as const, altText: "x", timeOfDay: null, isCover: false, ...o });
  it("flags what the homepage and property page need", () => {
    const h = Object.fromEntries(photoHealth([p({ category: "HERO", isCover: true }), p({ altText: null }), p({ timeOfDay: "DAWN" })]).map((x) => [x.key, x]));
    expect(h.hero.ok).toBe(true);
    expect(h.cover.ok).toBe(true);
    expect(h.count).toMatchObject({ ok: false, detail: "3 ready so far." });
    expect(h.alt).toMatchObject({ ok: false });
    expect(h.times.detail).toBe("Missing Noon, Golden hour, Night. Needed for “A Day at Urban Nova”.");
  });
  it("is all green for a complete set", () => {
    const set = [p({ category: "HERO", isCover: true }), ...(["DAWN", "NOON", "GOLDEN", "NIGHT"] as const).map((t) => p({ timeOfDay: t })), p(), p(), p()];
    expect(photoHealth(set).every((x) => x.ok)).toBe(true);
  });
});
