/**
 * Whether an offer code may be used on a stay. Pure (the caller loads the
 * counts). Minimum nights and minimum amount are checked by the pricing
 * function, which knows the stay; everything else is here.
 */
export type CouponRow = {
  code: string;
  active: boolean;
  validFrom: Date | null;
  validTo: Date | null;
  maxRedemptions: number | null;
  perGuestLimit: number | null;
  unitIds: string[];
};

export function couponProblem(c: CouponRow | null, ctx: { now: Date; unitId: string; redemptions: number; guestRedemptions: number }): string | null {
  if (!c || !c.active) return "That code isn't valid.";
  if (c.validFrom && ctx.now < c.validFrom) return "That code isn't active yet.";
  if (c.validTo && ctx.now > c.validTo) return "That code has expired.";
  if (c.unitIds.length && !c.unitIds.includes(ctx.unitId)) return "That code doesn't apply to this residence.";
  if (c.maxRedemptions != null && ctx.redemptions >= c.maxRedemptions) return "That code has been fully used.";
  if (c.perGuestLimit != null && ctx.guestRedemptions >= c.perGuestLimit) return "You've already used that code.";
  return null;
}

export const normaliseCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
