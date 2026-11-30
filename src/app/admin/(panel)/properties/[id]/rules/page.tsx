import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { loadUnit } from "@/features/units/data";
import { db } from "@/lib/db";
import { RulesForm } from "./rules-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Rules & policies" };

export default async function RulesTab({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [loaded, presets, settings] = await Promise.all([
    loadUnit(id),
    db.cancellationPolicy.findMany({ where: { isPreset: true }, orderBy: { name: "asc" } }),
    db.settings.findUnique({ where: { id: 1 }, select: { defaultCheckInTime: true, defaultCheckOutTime: true, defaultCancellationId: true } }),
  ]);
  if (!loaded) notFound();
  const m = loaded.merged;
  return (
    <RulesForm
      unitId={id}
      initial={{
        houseRules: m.houseRules,
        checkInTime: m.checkInTime,
        checkOutTime: m.checkOutTime,
        cancellationPolicyId: m.cancellationPolicyId,
        customCancellation: m.customCancellation,
      }}
      presets={presets.map((p) => ({ id: p.id, name: p.name, summary: p.summary }))}
      defaults={{ checkIn: settings?.defaultCheckInTime ?? "14:00", checkOut: settings?.defaultCheckOutTime ?? "11:00" }}
    />
  );
}
