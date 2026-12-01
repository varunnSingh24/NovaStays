import { cacheLife, cacheTag } from "next/cache";
import { OG_SIZE, ogImage } from "@/features/seo/og";
import { db } from "@/lib/db";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "A residence at Urban Nova Stays";

async function residence(slug: string) {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const photoSel = { id: true, variantVersion: true, widths: true } as const;
  const u = await db.unit.findFirst({
    where: { slug, status: "PUBLISHED", deletedAt: null },
    select: { name: true, tagline: true, placeholderFields: true, ogPhoto: { select: { ...photoSel, status: true, deletedAt: true } }, photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: photoSel } },
  });
  if (!u) return null;
  const og = u.ogPhoto && u.ogPhoto.status === "READY" && !u.ogPhoto.deletedAt ? u.ogPhoto : null;
  return { name: u.name, tagline: u.placeholderFields.includes("tagline") ? null : u.tagline, photo: og ?? u.photos[0] ?? null };
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const u = await residence(slug);
  return ogImage({ title: u?.name ?? "Urban Nova Stays", kicker: "Urban Nova Stays", line: u?.tagline, photo: u?.photo ?? null });
}
