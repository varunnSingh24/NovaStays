import { cacheLife, cacheTag } from "next/cache";
import { OG_SIZE, ogImage } from "@/features/seo/og";
import { TAGLINE } from "@/lib/brand";
import { db } from "@/lib/db";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Urban Nova Stays";

/** The homepage card: the first published residence's cover, under the name. */
async function cover() {
  "use cache";
  cacheLife("max");
  cacheTag("units", "homepage");
  const u = await db.unit.findFirst({
    where: { status: "PUBLISHED", deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
    select: { photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true, variantVersion: true, widths: true } } },
  });
  return u?.photos[0] ?? null;
}

export default async function Image() {
  return ogImage({ title: "Urban Nova Stays", kicker: "Private residences", line: TAGLINE, photo: await cover(), wordmark: true });
}
