import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { siteUrl } from "@/features/seo/indexing";
import { db } from "@/lib/db";

/** Published residences and reviewed policy pages. Draft legal pages stay out until your lawyer has approved them. */
async function entries() {
  "use cache";
  cacheLife("hours");
  cacheTag("units", "legal");
  const [units, legal] = await Promise.all([
    db.unit.findMany({ where: { status: "PUBLISHED", deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { slug: true, updatedAt: true } }),
    db.legalPage.findMany({ where: { reviewedAt: { not: null } }, select: { slug: true, updatedAt: true } }),
  ]);
  return { units, legal };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { units, legal } = await entries();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/stay`, changeFrequency: "daily", priority: 0.8 },
    ...units.map((u) => ({ url: `${base}/residences/${u.slug}`, lastModified: u.updatedAt, changeFrequency: "weekly" as const, priority: 0.9 })),
    ...legal.map((l) => ({ url: `${base}/${l.slug}`, lastModified: l.updatedAt, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
