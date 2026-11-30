import "server-only";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";

const DAYS = 30;

/**
 * Permanently remove what has sat in Trash for 30 days. Properties with booking
 * records are never purged (those records are kept for accounts and tax); they
 * stay in Trash. Database rows go first and files second, so a storage hiccup
 * leaves orphan files, never rows pointing at missing files.
 */
export async function purgeExpiredTrash() {
  const cutoff = new Date(Date.now() - DAYS * 864e5);
  const result = { photos: 0, units: 0, keptForBookings: 0 };

  const photos = await db.photo.findMany({ where: { deletedAt: { lt: cutoff } }, select: { id: true, originalKey: true } });
  for (const p of photos) {
    const variants = await storage().list("photos", `${p.id}/`);
    await db.$transaction([
      db.homeChapterPhoto.deleteMany({ where: { photoId: p.id } }),
      db.floorPlanHotspot.updateMany({ where: { photoId: p.id }, data: { photoId: null } }),
      db.unit.updateMany({ where: { ogPhotoId: p.id }, data: { ogPhotoId: null } }),
      db.photo.delete({ where: { id: p.id } }),
    ]);
    await storage().remove("originals", [p.originalKey]).catch(() => undefined);
    if (variants.length) await storage().remove("photos", variants).catch(() => undefined);
    result.photos++;
  }

  const units = await db.unit.findMany({ where: { deletedAt: { lt: cutoff } }, select: { id: true, _count: { select: { bookings: true } } } });
  for (const u of units) {
    if (u._count.bookings > 0) {
      result.keptForBookings++;
      continue;
    }
    const unitPhotos = await db.photo.findMany({ where: { unitId: u.id }, select: { id: true, originalKey: true } });
    const variants = (await Promise.all(unitPhotos.map((p) => storage().list("photos", `${p.id}/`)))).flat();
    await db.$transaction([
      db.homeChapterPhoto.deleteMany({ where: { photoId: { in: unitPhotos.map((p) => p.id) } } }),
      db.unit.update({ where: { id: u.id }, data: { ogPhotoId: null } }),
      db.photo.deleteMany({ where: { unitId: u.id } }),
      db.unit.delete({ where: { id: u.id } }),
    ]);
    await storage().remove("originals", unitPhotos.map((p) => p.originalKey)).catch(() => undefined);
    if (variants.length) await storage().remove("photos", variants).catch(() => undefined);
    result.units++;
  }
  return result;
}
