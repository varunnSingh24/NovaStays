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

function toView(u: Row, fields: UnitFields) {
  const names = new Map(u.amenities.map((a) => [a.amenityId, a.amenity]));
  return {
    id: u.id,
    status: u.status,
    ...fields,
    amenityList: fields.amenities.map((a) => ({ name: names.get(a.amenityId)?.name ?? "", group: names.get(a.amenityId)?.group ?? "", note: a.note ?? null })).filter((a) => a.name),
    cancellationSummary: fields.customCancellation?.summary ?? u.cancellationPolicy?.summary ?? null,
    fromNightlyPaise: u.ratePlan?.baseNightlyPaise ?? 0,
    photos: u.photos,
  };
}

export type ResidenceView = ReturnType<typeof toView>;

/** Published or Hidden (bookable by link) properties. Cached until an admin change revalidates it. */
export async function getPublicResidence(slug: string): Promise<ResidenceView | null> {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const u = await db.unit.findFirst({ where: { slug, deletedAt: null, status: { in: ["PUBLISHED", "HIDDEN"] } }, include });
  if (!u) return null;
  cacheTag(`unit:${u.id}`);
  return toView(u, liveFields(u));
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
  return toView(u, mergeDraft(liveFields(u), readDraft(u)));
}
