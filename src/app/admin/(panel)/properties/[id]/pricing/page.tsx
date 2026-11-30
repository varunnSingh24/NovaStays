import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { toRupees } from "@/features/units/pricing";
import { db } from "@/lib/db";
import { PricingForm } from "./pricing-form";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export const metadata = { title: "Pricing" };

export default async function PricingTab({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const plan = await db.ratePlan.findUnique({ where: { unitId: id }, include: { seasons: { orderBy: { startDate: "asc" } } } });
  if (!plan) notFound();
  const d = (x: Date) => x.toISOString().slice(0, 10);
  return (
    <PricingForm
      unitId={id}
      readOnly={admin.role !== "OWNER"}
      initial={{
        baseNightly: toRupees(plan.baseNightlyPaise)!,
        weekendNightly: toRupees(plan.weekendNightlyPaise),
        weekendNights: plan.weekendNights,
        minNights: plan.minNights,
        maxNights: plan.maxNights,
        cleaningFee: toRupees(plan.cleaningFeePaise)!,
        extraGuest: toRupees(plan.extraGuestPaise)!,
        deposit: toRupees(plan.depositPaise)!,
        seasons: plan.seasons.map((s) => ({
          name: s.name,
          startDate: d(s.startDate),
          endDate: d(s.endDate),
          nightly: toRupees(s.nightlyPaise),
          weekendNightly: toRupees(s.weekendNightlyPaise),
          minNights: s.minNights,
          priority: s.priority,
        })),
      }}
    />
  );
}
