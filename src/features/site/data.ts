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

/** Public contact details, only those that are filled in (never a "Needs info" placeholder). */
export async function getPublicContact() {
  "use cache";
  cacheLife("max");
  cacheTag("settings");
  const s = await db.settings.findUnique({ where: { id: 1 }, select: { email: true, whatsapp: true, phone: true, placeholderFields: true } });
  const known = (field: "email" | "whatsapp" | "phone") => (s?.[field] && !s.placeholderFields.includes(field) ? s[field] : null);
  return { email: known("email"), whatsapp: known("whatsapp"), phone: known("phone") };
}
export type PublicContact = Awaited<ReturnType<typeof getPublicContact>>;
