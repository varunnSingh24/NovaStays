import "server-only";
import { db } from "@/lib/db";
import type { ISODate } from "@/lib/dates";

/**
 * Which published residences are free for [from, to) and fit the party.
 * Reads the same rules the database enforces: live bookings (an unexpired hold,
 * confirmed, checked in) and owner blocks overlap = unavailable. Minimum stay
 * is the largest of the rate plan's and any season the stay touches.
 *
 * This is a read for showing options; the booking itself is still protected by
 * the exclusion constraints when a hold is created (Phase 5).
 */
export async function findAvailable(stay: { from: ISODate; to: ISODate; guests: number }) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT u.id
    FROM "Unit" u
    JOIN "RatePlan" rp ON rp."unitId" = u.id
    WHERE u.status = 'PUBLISHED' AND u."deletedAt" IS NULL
      AND u."maxGuests" >= ${stay.guests}
      AND rp."baseNightlyPaise" > 0
      AND NOT EXISTS (
        SELECT 1 FROM "Booking" b
        WHERE b."unitId" = u.id
          AND b.stay && daterange(${stay.from}::date, ${stay.to}::date, '[)')
          AND (b.status IN ('CONFIRMED', 'CHECKED_IN') OR (b.status = 'HELD' AND b."holdExpiresAt" > now()))
      )
      AND NOT EXISTS (
        SELECT 1 FROM "BlockedDate" k
        WHERE k."unitId" = u.id AND k.stay && daterange(${stay.from}::date, ${stay.to}::date, '[)')
      )
      AND (${stay.to}::date - ${stay.from}::date) >= GREATEST(
        rp."minNights",
        COALESCE((
          SELECT max(s."minNights") FROM "SeasonalRate" s
          WHERE s."ratePlanId" = rp.id AND s."minNights" IS NOT NULL
            AND daterange(s."startDate", s."endDate", '[)') && daterange(${stay.from}::date, ${stay.to}::date, '[)')
        ), 1)
      )
      AND (rp."maxNights" IS NULL OR (${stay.to}::date - ${stay.from}::date) <= rp."maxNights")`;
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  return db.unit.findMany({
    where: { id: { in: ids } },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true, number: true, slug: true, name: true, type: true, maxGuests: true, view: true, tagline: true,
      ratePlan: { select: { baseNightlyPaise: true } },
      photos: {
        where: { status: "READY", deletedAt: null },
        orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
        take: 1,
        select: { id: true, variantVersion: true, widths: true, width: true, height: true, blurDataUrl: true, dominantColor: true, focalX: true, focalY: true, altText: true },
      },
    },
  });
}
