import { requireAdmin } from "@/features/auth/guards";
import type { RoomInfo } from "@/features/floorplans/svg";
import { db } from "@/lib/db";
import { FloorPlanEditor } from "./floor-plan-editor";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Floor plan" };

export default async function FloorPlanTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [plan, photos] = await Promise.all([
    db.floorPlan.findFirst({ where: { unitId: id, isActive: true }, include: { hotspots: true }, orderBy: { createdAt: "desc" } }),
    db.photo.findMany({
      where: { unitId: id, deletedAt: null, status: "READY" },
      orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
      select: { id: true, variantVersion: true, widths: true, roomLabel: true, altText: true },
    }),
  ]);
  return (
    <FloorPlanEditor
      unitId={id}
      plan={
        plan
          ? {
              id: plan.id,
              markup: plan.svgMarkup,
              rooms: plan.rooms as RoomInfo[],
              metresPerUnit: plan.metresPerUnit,
              wallHeightM: plan.wallHeightM,
              hotspots: plan.hotspots.map((h) => ({ roomLabel: h.roomLabel, x: h.x, y: h.y, photoId: h.photoId })),
            }
          : null
      }
      photos={photos}
    />
  );
}
