import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { CouponEditor } from "./editor";

export const metadata = { title: "Offer codes" };
export const instant = false;

const day = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : null);

export default async function CouponsPage() {
  const admin = await requireAdmin();
  const [coupons, units] = await Promise.all([
    db.coupon.findMany({ orderBy: [{ active: "desc" }, { createdAt: "desc" }], include: { _count: { select: { redemptions: true } } } }),
    db.unit.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { id: true, name: true } }),
  ]);
  const owner = admin.role === "OWNER";
  const blank = { code: "", kind: "PERCENT" as const, value: 1000, maxDiscountPaise: null, minNights: null, minSubtotalPaise: null, validFrom: null, validTo: null, maxRedemptions: null, perGuestLimit: 1, unitIds: [] as string[], active: true };
  return (
    <main className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={1}>Offer codes</SectionLabel>
        <h1 className="display text-display-md">{coupons.filter((c) => c.active).length} active</h1>
        <p className="max-w-[65ch] text-muted">A code takes money off the nights only (not cleaning or the deposit), before GST. A use counts once the booking is paid. {owner ? "" : "Only the owner can change these."}</p>
      </header>
      <div className="flex flex-col gap-6">
        {owner ? <CouponEditor units={units} initial={blank} usedLabel="New code" /> : null}
        {coupons.map((c) => (
          <CouponEditor
            key={c.id}
            units={units}
            readOnly={!owner}
            usedLabel={`Used ${c._count.redemptions}${c.maxRedemptions ? ` of ${c.maxRedemptions}` : ""} time${c._count.redemptions === 1 ? "" : "s"}`}
            initial={{ id: c.id, code: c.code, kind: c.kind, value: c.value, maxDiscountPaise: c.maxDiscountPaise, minNights: c.minNights, minSubtotalPaise: c.minSubtotalPaise, validFrom: day(c.validFrom), validTo: day(c.validTo), maxRedemptions: c.maxRedemptions, perGuestLimit: c.perGuestLimit, unitIds: c.unitIds, active: c.active }}
          />
        ))}
      </div>
    </main>
  );
}
