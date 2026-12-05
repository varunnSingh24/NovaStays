/**
 * First-run seed: `npm run db:seed` (also runs after `prisma migrate reset`).
 *
 * Rules:
 *   • Never invent business facts. Anything not supplied in the brief is a clearly
 *     marked placeholder, listed in `placeholderFields`, and shows as "Needs info" in admin.
 *   • Idempotent and non-destructive: every write is create-if-missing. Re-running
 *     the seed after you've edited real content changes nothing you've touched.
 */
import "../scripts/load-env";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { LEGAL_DRAFTS } from "./legal-drafts";
import { pgConnectionString } from "../src/lib/env-aliases";

// ── What the brief actually states ───────────────────────────────────────────
// 10 luxury flats + 1 studio. Everything else per unit is unknown → placeholder.
const UNIT_COUNT_FLATS = 10;

const UNIT_PLACEHOLDERS = [
  "name",
  "type",
  "maxGuests",
  "bedrooms",
  "beds",
  "bathrooms",
  "areaSqft",
  "floor",
  "view",
  "signatureFeature",
  "tagline",
  "story",
  "specs",
  "houseRules",
  "location",
  "rates",
  "cleaningFee",
  "extraGuestFee",
  "deposit",
  "minNights",
  "photos",
];

const SETTINGS_PLACEHOLDERS = [
  "city",
  "address",
  "legalName",
  "phone",
  "whatsapp",
  "email",
  "gstin",
  "checkInOut",
  "defaultCancellation",
  "taxRates",
  "idRetention",
  "notifications",
  "logo",
];

/** Generic, selectable presets, not your policy. You pick the default in Settings. */
const CANCELLATION_PRESETS = [
  {
    id: "preset-flexible",
    name: "Flexible",
    summary: "Full refund up to 48 hours before check-in. No refund after that.",
    rules: [
      { minHoursBeforeCheckIn: 48, refundPercent: 100 },
      { minHoursBeforeCheckIn: 0, refundPercent: 0 },
    ],
  },
  {
    id: "preset-moderate",
    name: "Moderate",
    summary: "Full refund up to 7 days before check-in, half up to 48 hours before, none after.",
    rules: [
      { minHoursBeforeCheckIn: 168, refundPercent: 100 },
      { minHoursBeforeCheckIn: 48, refundPercent: 50 },
      { minHoursBeforeCheckIn: 0, refundPercent: 0 },
    ],
  },
  {
    id: "preset-strict",
    name: "Strict",
    summary: "Half refund up to 14 days before check-in. No refund after that.",
    rules: [
      { minHoursBeforeCheckIn: 336, refundPercent: 50 },
      { minHoursBeforeCheckIn: 0, refundPercent: 0 },
    ],
  },
];

/**
 * GST on accommodation as in force from 22 Sep 2025. PLACEHOLDER: confirm the
 * current rates and conditions with your CA before going live. Editable in Settings.
 */
const TAX_RULES = [
  { id: "gst-upto-7500", name: "GST 5% (tariff ≤ ₹7,500/night, no ITC)", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500 },
  { id: "gst-above-7500", name: "GST 18% (tariff > ₹7,500/night)", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800 },
];

/** Master amenity list to pick from. Nothing is assigned to any unit. */
const AMENITIES: Record<string, string[]> = {
  Kitchen: ["Espresso machine", "Induction hob", "Oven", "Dishwasher", "Full-size refrigerator", "Cookware & tableware", "Water purifier"],
  Bath: ["Rain shower", "Bathtub", "Bath amenities", "Hair dryer", "Bathrobes & slippers"],
  Comfort: ["Air conditioning", "Blackout curtains", "Premium linen", "Washing machine", "Dryer", "Iron & board"],
  Work: ["High-speed Wi-Fi", "Work desk", "Ergonomic chair"],
  Entertainment: ["Smart TV", "Streaming apps", "Bluetooth speaker"],
  Building: ["Lift", "Power backup", "24-hour security", "Parking", "Housekeeping", "Concierge"],
  Outdoors: ["Balcony", "Terrace"],
};

/**
 * Homepage chapter copy. Only the arrival headline and one Day line come from
 * the brief, and the brief marks those as placeholder copy too.
 */
const CHAPTERS: { key: Prisma.HomeChapterCreateInput["key"]; content: Prisma.InputJsonValue; enabled?: boolean }[] = [
  { key: "PRELOADER", content: { placeholder: true } },
  { key: "ARRIVAL", content: { placeholder: true, headline: ["Not a rental.", "A residence."] } },
  { key: "MANIFESTO", content: { placeholder: true, lines: ["[Manifesto line one]", "[Manifesto line two]", "[Manifesto line three]"] } },
  // Numbers only, all from residences and Settings: nothing to write, so on by default.
  { key: "AT_A_GLANCE", content: { title: "At a glance" } },
  { key: "COLLECTION", content: { placeholder: true, title: "The Collection" } },
  {
    key: "DAY",
    content: {
      placeholder: true,
      title: "A Day at Urban Nova",
      moments: [
        { slot: "DAWN", time: "06:10", line: "Coffee on the balcony before the city wakes." },
        { slot: "NOON", time: "12:40", line: "[Noon line]" },
        { slot: "GOLDEN", time: "17:50", line: "[Golden hour line]" },
        { slot: "NIGHT", time: "22:30", line: "[Night line]" },
      ],
    },
  },
  { key: "DETAILS", content: { placeholder: true, title: "The Details" } },
  { key: "FLOOR_PLAN", content: { placeholder: true, title: "Floor plan to space" }, enabled: false },
  { key: "NEIGHBOURHOOD", content: { placeholder: true, title: "The Neighbourhood" }, enabled: false },
  // Hidden until real reviews exist. Testimonials are never generated.
  { key: "GUEST_WORDS", content: { title: "Guest Words" }, enabled: false },
  { key: "RESERVE", content: { placeholder: true, line: "[Reserve invitation line]" } },
  { key: "FOOTER", content: { placeholder: true } },
];

export async function seed(prisma: PrismaClient) {
  await prisma.$transaction(async (tx) => {
    for (const p of CANCELLATION_PRESETS) {
      await tx.cancellationPolicy.upsert({ where: { id: p.id }, update: {}, create: { ...p, isPreset: true } });
    }

    await tx.settings.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        businessName: "Urban Nova Stays",
        notifyEmails: [],
        notifyWhatsapps: [],
        placeholderFields: SETTINGS_PLACEHOLDERS,
      },
    });

    // Legal page drafts: created once, never overwritten (your lawyer's edits stay).
    for (const page of LEGAL_DRAFTS) {
      await tx.legalPage.upsert({ where: { slug: page.slug }, update: {}, create: page });
    }

    for (const t of TAX_RULES) {
      await tx.taxRule.upsert({
        where: { id: t.id },
        update: {},
        create: { ...t, effectiveFrom: new Date("2025-09-22") },
      });
    }

    for (const [group, names] of Object.entries(AMENITIES)) {
      for (const name of names) {
        await tx.amenity.upsert({ where: { name }, update: {}, create: { name, group } });
      }
    }

    const units = [
      ...Array.from({ length: UNIT_COUNT_FLATS }, (_, i) => ({
        number: i + 1,
        slug: `residence-${String(i + 1).padStart(2, "0")}`,
        name: `Residence ${String(i + 1).padStart(2, "0")}`,
        type: "OTHER" as const, // flat type (1BHK/2BHK…) not yet supplied
        placeholderFields: UNIT_PLACEHOLDERS,
      })),
      {
        number: UNIT_COUNT_FLATS + 1,
        slug: "the-studio",
        name: "The Studio",
        type: "STUDIO" as const, // known: the brief says one studio
        placeholderFields: UNIT_PLACEHOLDERS.filter((f) => f !== "type"),
      },
    ];

    for (const u of units) {
      await tx.unit.upsert({
        where: { slug: u.slug },
        update: {},
        create: {
          ...u,
          status: "DRAFT",
          sortOrder: u.number,
          // Placeholder numbers so the schema is satisfied; flagged in placeholderFields.
          // A unit can't be published while "rates" or "maxGuests" are placeholders (Phase 2 rule).
          maxGuests: 2,
          bedrooms: u.type === "STUDIO" ? 0 : 1,
          beds: 1,
          bathrooms: 1,
          ratePlan: { create: { baseNightlyPaise: 0, minNights: 1 } },
          icalFeed: { create: { exportToken: crypto.randomUUID().replace(/-/g, "") } },
        },
      });
    }

    for (const c of CHAPTERS) {
      await tx.homeChapter.upsert({
        where: { key: c.key },
        update: {},
        create: { key: c.key, content: c.content, enabled: c.enabled ?? true },
      });
    }
    // One-time setup, often run from a build machine far from the database
    // (Vercel builds in the US; the database is in Mumbai): ~100 round trips.
  }, { timeout: 180_000, maxWait: 30_000 });

  return {
    units: await prisma.unit.count(),
    amenities: await prisma.amenity.count(),
    chapters: await prisma.homeChapter.count(),
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: pgConnectionString(url) }) });
  try {
    const counts = await seed(prisma);
    console.log(`Seeded: ${counts.units} units, ${counts.amenities} amenities, ${counts.chapters} homepage chapters.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
