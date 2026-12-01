import "server-only";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";

/**
 * ID documents are kept only as long as needed (DPDP):
 *   • for a stay: until check-out + Settings.idRetentionDays (GuestDocument.deleteAfter);
 *   • for a hold that never became a booking (expired, cancelled before payment): one day.
 * The file goes; the row stays, marked purgedAt, as proof of deletion.
 */
export async function purgeGuestDocuments(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const due = await db.guestDocument.findMany({
    where: {
      purgedAt: null,
      OR: [
        { deleteAfter: { lt: now } },
        { booking: { status: { in: ["EXPIRED", "CANCELLED"] }, confirmedAt: null, updatedAt: { lt: dayAgo } } },
      ],
    },
    select: { id: true, storageKey: true },
    take: 500,
  });
  for (let i = 0; i < due.length; i += 100) {
    const batch = due.slice(i, i + 100);
    await storage().remove("guest-docs", batch.map((d) => d.storageKey));
    await db.guestDocument.updateMany({ where: { id: { in: batch.map((d) => d.id) } }, data: { purgedAt: now } });
  }
  return { purgedDocuments: due.length };
}
