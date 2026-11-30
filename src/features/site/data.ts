import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";

/** Small, cached facts the site chrome needs on every page. */
export async function getSiteInfo() {
  "use cache";
  cacheLife("max");
  cacheTag("units");
  const agg = await db.unit.aggregate({ where: { status: "PUBLISHED", deletedAt: null }, _max: { maxGuests: true } });
  return { maxGuests: Math.max(2, agg._max.maxGuests ?? 2) };
}
