import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import type { RoomInfo } from "@/features/floorplans/svg";
import { db } from "@/lib/db";
import { glance } from "./glance";
import { publicLines, publicText, readContent, type ChapterContent, type ChapterKey } from "./schema";

/**
 * Everything the homepage renders, as plain serialisable data.
 *
 * Photos come from the editor's chapter slots first, then sensible fallbacks
 * (a property's hero, its time-of-day shots, its details). On the public page
 * only photos of PUBLISHED properties or the Brand library can appear, so a
 * draft or hidden residence never leaks onto the homepage.
 */

export const homePhotoSelect = {
  id: true, variantVersion: true, widths: true, width: true, height: true, blurDataUrl: true, dominantColor: true, palette: true,
  focalX: true, focalY: true, altText: true, caption: true, category: true, roomLabel: true, timeOfDay: true, depthKey: true, unitId: true,
} satisfies Prisma.PhotoSelect;

export type HomePhoto = Prisma.PhotoGetPayload<{ select: typeof homePhotoSelect }>;

type Visible = { preview: boolean };

const visiblePhoto = ({ preview }: Visible): Prisma.PhotoWhereInput => ({
  status: "READY",
  deletedAt: null,
  ...(preview ? {} : { OR: [{ unitId: null }, { unit: { status: "PUBLISHED", deletedAt: null } }] }),
});

async function load({ preview }: Visible) {
  const [chapters, slots, units, settings, reviews, places, residenceCount] = await Promise.all([
    db.homeChapter.findMany(),
    db.homeChapterPhoto.findMany({
      where: { isDraft: preview ? undefined : false, photo: visiblePhoto({ preview }) },
      orderBy: { sortOrder: "asc" },
      include: { photo: { select: homePhotoSelect } },
    }),
    db.unit.findMany({
      where: { deletedAt: null, status: preview ? { in: ["PUBLISHED", "HIDDEN", "DRAFT"] } : "PUBLISHED" },
      orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
      select: {
        id: true, number: true, slug: true, name: true, type: true, tagline: true, maxGuests: true, bedrooms: true, view: true, specs: true,
        lat: true, lng: true, status: true, checkInTime: true,
        ratePlan: { select: { baseNightlyPaise: true } },
        photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], select: { ...homePhotoSelect, isCover: true } },
      },
    }),
    db.settings.findUnique({ where: { id: 1 } }),
    db.review.findMany({ where: { published: true }, orderBy: { sortOrder: "asc" }, select: { id: true, quote: true, authorName: true, authorCity: true, stayedOn: true } }),
    // Site-wide places, plus each listed residence's own (added in its Location tab).
    db.place.findMany({
      where: { OR: [{ unitId: null }, { unit: { deletedAt: null, status: preview ? { in: ["PUBLISHED", "HIDDEN", "DRAFT"] } : "PUBLISHED" } }] },
      orderBy: [{ travelMinutes: "asc" }, { sortOrder: "asc" }],
    }),
    db.unit.count({ where: { deletedAt: null, status: { not: "ARCHIVED" } } }),
  ]);
  return { chapters, slots, units, settings, reviews, places, residenceCount };
}

function build(raw: Awaited<ReturnType<typeof load>>, { preview }: Visible) {
  const byKey = new Map(raw.chapters.map((c) => [c.key, c]));
  const content = <K extends ChapterKey>(k: K): ChapterContent<K> => {
    const row = byKey.get(k);
    return readContent(k, preview && row?.draft ? row.draft : row?.content);
  };
  const enabled = (k: ChapterKey) => byKey.get(k)?.enabled ?? false;

  // In preview, a chapter with unpublished photo changes shows its draft rows
  // (even none); everywhere else, only live rows.
  const draftChapters = new Set(raw.chapters.filter((c) => c.photosDraft).map((c) => c.key));
  const slotRows = raw.slots.filter((s) => (preview && draftChapters.has(s.chapterKey) ? s.isDraft : !s.isDraft));
  const slot = (k: ChapterKey, name: string) => slotRows.filter((s) => s.chapterKey === k && s.slot === name).map((s) => s.photo);

  const units = raw.units.map((u) => {
    const cover = u.photos.find((p) => p.isCover) ?? u.photos[0] ?? null;
    return {
      id: u.id, number: u.number, slug: u.slug, name: u.name, type: u.type, tagline: u.tagline, maxGuests: u.maxGuests,
      bedrooms: u.bedrooms, view: u.view, status: u.status, checkInTime: u.checkInTime,
      fromNightlyPaise: u.ratePlan?.baseNightlyPaise ?? 0,
      cover: cover ? stripCover(cover) : null,
      lat: u.lat == null ? null : Number(u.lat),
      lng: u.lng == null ? null : Number(u.lng),
      specs: (u.specs as { label: string; value: number; unit?: string | null; prefix?: string | null }[] | null) ?? [],
      photos: u.photos.map(stripCover),
    };
  });
  const listed = units.filter((u) => preview || u.status === "PUBLISHED");
  const allUnitPhotos = listed.flatMap((u) => u.photos);

  // ── chapters ──
  const arrival = content("ARRIVAL");
  const hero =
    slot("ARRIVAL", "hero")[0] ??
    allUnitPhotos.find((p) => p.category === "HERO") ??
    listed.find((u) => u.cover)?.cover ??
    null;

  const day = content("DAY");
  const dayMoments = day.moments
    .map((m) => ({
      ...m,
      line: publicText(m.line, preview),
      photo: slot("DAY", m.slot)[0] ?? allUnitPhotos.find((p) => p.timeOfDay === m.slot) ?? null,
    }))
    .filter((m) => m.photo);

  const details = content("DETAILS");
  const detailPhotos = (slot("DETAILS", "detail").length ? slot("DETAILS", "detail") : allUnitPhotos.filter((p) => p.category === "DETAIL")).slice(0, 6);
  const facts = details.facts?.length ? details.facts : (listed.find((u) => u.specs.length)?.specs ?? []).slice(0, 6);

  const manifesto = publicLines(content("MANIFESTO").lines, preview);
  const collection = content("COLLECTION");
  const reserve = content("RESERVE");
  const neighbourhood = content("NEIGHBOURHOOD");
  const centre = listed.find((u) => u.lat != null && u.lng != null);
  // Travel times are measured from one point, so show one set: the site-wide places
  // if there are any, otherwise those of the residence the map is centred on.
  const siteWide = raw.places.filter((p) => p.unitId === null);
  const nearby = siteWide.length ? siteWide : raw.places.filter((p) => centre && p.unitId === centre.id);

  return {
    preview,
    preloader: {
      enabled: enabled("PRELOADER"),
      fragments: (slot("PRELOADER", "fragment").length ? slot("PRELOADER", "fragment") : listed.map((u) => u.cover).filter((p): p is HomePhoto => Boolean(p))).slice(0, 8),
    },
    arrival: {
      headline: publicLines(arrival.headline, preview),
      kicker: publicText(arrival.kicker, preview),
      hero,
    },
    manifesto: {
      enabled: enabled("MANIFESTO") && manifesto.length > 0,
      lines: manifesto,
      background: slot("MANIFESTO", "background")[0] ?? listed.find((u) => u.cover)?.cover ?? null,
    },
    glance: {
      enabled: enabled("AT_A_GLANCE") && listed.length > 0,
      title: publicText(content("AT_A_GLANCE").title, preview) ?? "At a glance",
      ...glance(listed, raw.settings?.defaultCheckInTime ?? null),
    },
    collection: {
      enabled: enabled("COLLECTION") && listed.length > 0,
      title: publicText(collection.title, preview) ?? "The Collection",
      intro: publicText(collection.intro, preview),
      units: listed.map(({ photos: _p, specs: _s, lat: _la, lng: _ln, ...u }) => (void [_p, _s, _la, _ln], u)),
      /** Chapter on, nothing published yet, but residences exist: say they're coming rather than show nothing. */
      comingSoon: enabled("COLLECTION") && listed.length === 0 && raw.residenceCount > 0 ? raw.residenceCount : 0,
    },
    day: {
      enabled: enabled("DAY") && dayMoments.length >= 2,
      title: publicText(day.title, preview) ?? "A Day at Urban Nova",
      moments: dayMoments,
    },
    details: {
      // Photos alone (no intro, no numbers) read as unfinished, so the chapter waits for words.
      enabled: enabled("DETAILS") && detailPhotos.length > 0 && Boolean(publicText(details.intro, preview) || facts.length),
      title: publicText(details.title, preview) ?? "The Details",
      intro: publicText(details.intro, preview),
      photos: detailPhotos,
      facts: facts.map((f) => ({ label: f.label, value: f.value, unit: f.unit ?? null, prefix: f.prefix ?? null })),
    },
    floorPlanUnitId: byKey.get("FLOOR_PLAN")?.featuredUnitId ?? null,
    floorPlanEnabled: enabled("FLOOR_PLAN"),
    floorPlanTitle: publicText(content("FLOOR_PLAN").title, preview) ?? "Floor plan to space",
    floorPlanIntro: publicText(content("FLOOR_PLAN").intro, preview),
    neighbourhood: {
      enabled: enabled("NEIGHBOURHOOD") && nearby.length > 0 && Boolean(centre),
      title: publicText(neighbourhood.title, preview) ?? "The Neighbourhood",
      intro: publicText(neighbourhood.intro, preview),
      centre: centre ? { lat: centre.lat!, lng: centre.lng! } : null,
      places: nearby.map((p) => ({ id: p.id, name: p.name, category: p.category, lat: Number(p.lat), lng: Number(p.lng), minutes: p.travelMinutes, mode: p.travelMode })),
    },
    guestWords: {
      // Never generated: hidden entirely until real reviews are published.
      enabled: enabled("GUEST_WORDS") && raw.reviews.length > 0,
      title: publicText(content("GUEST_WORDS").title, preview) ?? "Guest Words",
      reviews: raw.reviews.map((r) => ({ ...r, stayedOn: r.stayedOn?.toISOString().slice(0, 7) ?? null })),
    },
    /** How booking works: facts from how the site behaves, not marketing copy. */
    promise: {
      holdMinutes: raw.settings?.holdMinutes ?? 15,
    },
    reserve: {
      enabled: enabled("RESERVE"),
      line: publicText(reserve.line, preview),
      background: slot("RESERVE", "background")[0] ?? dayMoments.find((m) => m.slot === "NIGHT")?.photo ?? hero,
      maxGuests: Math.max(2, ...listed.map((u) => u.maxGuests)),
    },
    footer: {
      note: publicText(content("FOOTER").note, preview),
      businessName: raw.settings?.businessName ?? "Urban Nova Stays",
      phone: raw.settings?.phone ?? null,
      whatsapp: raw.settings?.whatsapp ?? null,
      email: raw.settings?.email ?? null,
      address: [raw.settings?.addressLine, raw.settings?.city].filter(Boolean).join(", ") || null,
      social: (raw.settings?.socialLinks as Record<string, string> | null) ?? {},
    },
  };
}

function stripCover<T extends HomePhoto & { isCover?: boolean }>(p: T): HomePhoto {
  const { isCover: _c, ...rest } = p;
  void _c;
  return rest;
}

export type Homepage = ReturnType<typeof build>;

/** Floor plan of the featured residence (or null). Separate, so its SVG isn't in every cache entry. */
export async function getFeaturedFloorPlan(unitId: string | null, preview: boolean) {
  if (!unitId) return null;
  const plan = await db.floorPlan.findFirst({
    where: { unitId, isActive: true, unit: preview ? { deletedAt: null } : { status: "PUBLISHED", deletedAt: null } },
    orderBy: { createdAt: "desc" },
    include: { unit: { select: { name: true, slug: true } }, hotspots: { include: { photo: { select: homePhotoSelect } } } },
  });
  if (!plan) return null;
  return {
    unitName: plan.unit.name,
    unitSlug: plan.unit.slug,
    markup: plan.svgMarkup,
    rooms: plan.rooms as RoomInfo[],
    metresPerUnit: plan.metresPerUnit,
    wallHeightM: plan.wallHeightM,
    hotspots: plan.hotspots.map((h) => ({ id: h.id, roomLabel: h.roomLabel, x: h.x, y: h.y, photo: h.photo })),
  };
}

/** Public homepage: cached until an admin change revalidates "homepage". */
export async function getHomepage() {
  "use cache";
  cacheLife("max");
  cacheTag("homepage", "units");
  const raw = await load({ preview: false });
  const home = build(raw, { preview: false });
  const floorPlan = home.floorPlanEnabled ? await getFeaturedFloorPlan(home.floorPlanUnitId, false) : null;
  return { ...home, floorPlan };
}

/** Draft-mode preview: drafts and unpublished residences included. Never cached. */
export async function getHomepagePreview() {
  const home = build(await load({ preview: true }), { preview: true });
  const floorPlan = home.floorPlanEnabled ? await getFeaturedFloorPlan(home.floorPlanUnitId, true) : null;
  return { ...home, floorPlan };
}

export type HomeData = Awaited<ReturnType<typeof getHomepage>>;
