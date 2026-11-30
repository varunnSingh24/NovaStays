import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";
import { LocationForm } from "./location-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Location" };

export default async function LocationTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const loaded = await loadUnit(id);
  if (!loaded) notFound();
  const m = loaded.merged;
  return <LocationForm unitId={id} initial={{ addressLine: m.addressLine, lat: m.lat, lng: m.lng, places: m.places }} />;
}
