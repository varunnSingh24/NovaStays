"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { normaliseCode } from "@/features/booking/coupons";
import { ActionError } from "@/lib/action-result";
import { isISODate } from "@/lib/dates";
import { db } from "@/lib/db";

const couponSchema = z
  .object({
    id: z.string().optional(),
    code: z.string().transform(normaliseCode).pipe(z.string().regex(/^[A-Z0-9]{3,20}$/, "3–20 letters or digits")),
    kind: z.enum(["PERCENT", "FLAT"]),
    value: z.number().int().min(1),
    maxDiscountPaise: z.number().int().min(0).nullable(),
    minNights: z.number().int().min(1).nullable(),
    minSubtotalPaise: z.number().int().min(0).nullable(),
    validFrom: z.string().refine(isISODate).nullable(),
    validTo: z.string().refine(isISODate).nullable(),
    maxRedemptions: z.number().int().min(1).nullable(),
    perGuestLimit: z.number().int().min(1).nullable(),
    unitIds: z.array(z.string()),
    active: z.boolean(),
  })
  .refine((v) => v.kind !== "PERCENT" || v.value <= 10_000, { path: ["value"], message: "At most 100%" })
  .refine((v) => !v.validFrom || !v.validTo || v.validTo >= v.validFrom, { path: ["validTo"], message: "Ends before it starts" });
export type CouponInput = z.input<typeof couponSchema>;

/** Create or edit an offer code. Bookings that already used it keep their price. Owner only. */
export async function saveCoupon(input: CouponInput) {
  return guarded("coupons.edit", async (admin) => {
    const parsed = couponSchema.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0].message);
    const { id, validFrom, validTo, ...v } = parsed.data;
    const data = {
      ...v,
      validFrom: validFrom ? new Date(`${validFrom}T00:00:00+05:30`) : null,
      // Valid through the end of that day in India.
      validTo: validTo ? new Date(`${validTo}T23:59:59+05:30`) : null,
    };
    const clash = await db.coupon.findUnique({ where: { code: v.code }, select: { id: true } });
    if (clash && clash.id !== id) throw new ActionError("Another offer already uses that code.");
    const saved = await db.$transaction(async (tx) => {
      const before = id ? await tx.coupon.findUnique({ where: { id } }) : null;
      const c = id ? await tx.coupon.update({ where: { id }, data }) : await tx.coupon.create({ data });
      await audit(tx, admin, id ? "coupon.update" : "coupon.create", { type: "Coupon", id: c.id }, before, c);
      return c;
    });
    revalidatePath("/admin/coupons");
    return { id: saved.id };
  });
}

export async function setCouponActive(id: string, active: boolean) {
  return guarded("coupons.edit", async (admin) => {
    await db.$transaction(async (tx) => {
      await tx.coupon.update({ where: { id }, data: { active } });
      await audit(tx, admin, active ? "coupon.activate" : "coupon.deactivate", { type: "Coupon", id });
    });
    revalidatePath("/admin/coupons");
    return {};
  });
}
