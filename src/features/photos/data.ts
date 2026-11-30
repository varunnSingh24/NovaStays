import "server-only";
import { readDraft } from "@/features/units/data";
import { db } from "@/lib/db";

/** Everything the photo manager needs, for one property (unitId) or the brand library (null). */
export async function loadPhotoManager(unitId: string | null) {
  const [photos, units, roomLabels] = await Promise.all([
    db.photo.findMany({
      where: { unitId, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, status: true, error: true, category: true, roomLabel: true, timeOfDay: true, altText: true, caption: true,
        focalX: true, focalY: true, isCover: true, variantVersion: true, widths: true, width: true, height: true,
        blurDataUrl: true, dominantColor: true, originalName: true, bytes: true,
      },
    }),
    db.unit.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.photo.findMany({ where: { roomLabel: { not: null }, deletedAt: null }, distinct: ["roomLabel"], select: { roomLabel: true } }),
  ]);
  const unit = unitId ? await db.unit.findUnique({ where: { id: unitId }, select: { name: true, draft: true } }) : null;
  // Suggestions use the name the admin sees in the header (the draft's, if renamed).
  const unitName = unit ? (readDraft(unit).name ?? unit.name) : null;
  return {
    photos,
    units,
    roomLabels: roomLabels.map((r) => r.roomLabel!).filter(Boolean),
    unitName,
  };
}

export type ManagedPhoto = Awaited<ReturnType<typeof loadPhotoManager>>["photos"][number];
