import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";
import { db } from "@/lib/db";
import { AmenitiesForm } from "./amenities-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Amenities" };

export default async function AmenitiesTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [loaded, master] = await Promise.all([loadUnit(id), db.amenity.findMany({ orderBy: [{ group: "asc" }, { name: "asc" }] })]);
  if (!loaded) notFound();
  return (
    <AmenitiesForm
      unitId={id}
      initial={{ amenities: loaded.merged.amenities }}
      master={master.map((a) => ({ id: a.id, name: a.name, group: a.group, isCustom: a.isCustom }))}
    />
  );
}
