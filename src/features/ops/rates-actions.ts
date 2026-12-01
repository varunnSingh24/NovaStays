"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { ActionError } from "@/lib/action-result";
import { isISODate } from "@/lib/dates";
import { db } from "@/lib/db";

const date = z.string().refine(isISODate, "Choose a date");

const taxSchema = z
  .array(
    z.object({
      id: z.string().optional(),
      name: z.string().trim().min(2).max(60),
      minTariffPaise: z.number().int().min(0),
      maxTariffPaise: z.number().int().min(0).nullable(),
      rateBps: z.number().int().min(0).max(2800),
      sacCode: z.string().trim().regex(/^\d{6}$/, "Six digits"),
      effectiveFrom: date,
      effectiveTo: date.nullable(),
    }),
  )
  .min(1, "Keep at least one GST rule")
  .superRefine((rules, ctx) => {
    rules.forEach((r, i) => {
      if (r.maxTariffPaise != null && r.maxTariffPaise < r.minTariffPaise) ctx.addIssue({ code: "custom", path: [i, "maxTariffPaise"], message: "Upper limit is below the lower one" });
      if (r.effectiveTo && r.effectiveTo <= r.effectiveFrom) ctx.addIssue({ code: "custom", path: [i, "effectiveTo"], message: "Ends before it starts" });
    });
  });

/** Replace the GST slabs (prices quoted from now on use them; existing bookings keep theirs). Owner only. */
export async function saveTaxRules(input: z.input<typeof taxSchema>) {
  return guarded("rates.edit", async (admin) => {
    const parsed = taxSchema.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0].message);
    await db.$transaction(async (tx) => {
      const before = await tx.taxRule.findMany();
      await tx.taxRule.deleteMany({});
      await tx.taxRule.createMany({
        data: parsed.data.map((r) => ({ name: r.name, minTariffPaise: r.minTariffPaise, maxTariffPaise: r.maxTariffPaise, rateBps: r.rateBps, sacCode: r.sacCode, effectiveFrom: new Date(`${r.effectiveFrom}T00:00:00Z`), effectiveTo: r.effectiveTo ? new Date(`${r.effectiveTo}T00:00:00Z`) : null })),
      });
      const s = await tx.settings.findUniqueOrThrow({ where: { id: 1 }, select: { placeholderFields: true } });
      await tx.settings.update({ where: { id: 1 }, data: { placeholderFields: s.placeholderFields.filter((f) => f !== "taxRates") } });
      await audit(tx, admin, "tax.update", { type: "TaxRule", id: "all" }, before, parsed.data);
    });
    revalidateTag("tax", { expire: 0 });
    revalidatePath("/admin/rates");
    return {};
  });
}

const policySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(60),
  summary: z.string().trim().min(10, "One sentence guests will read").max(240),
  refundsFees: z.boolean(),
  rules: z
    .array(z.object({ minHoursBeforeCheckIn: z.number().int().min(0).max(24 * 365), refundPercent: z.number().int().min(0).max(100) }))
    .min(1, "Add at least one rule")
    .refine((r) => new Set(r.map((x) => x.minHoursBeforeCheckIn)).size === r.length, "Two rules have the same number of hours"),
});

/** Create or edit a cancellation policy. Edits apply to future bookings only (each booking keeps the rules it was made under). */
export async function savePolicy(input: z.input<typeof policySchema>) {
  return guarded("rates.edit", async (admin) => {
    const parsed = policySchema.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0].message);
    const { id, ...v } = parsed.data;
    const rules = [...v.rules].sort((a, b) => b.minHoursBeforeCheckIn - a.minHoursBeforeCheckIn);
    const saved = await db.$transaction(async (tx) => {
      const before = id ? await tx.cancellationPolicy.findUnique({ where: { id } }) : null;
      const p = id ? await tx.cancellationPolicy.update({ where: { id }, data: { ...v, rules } }) : await tx.cancellationPolicy.create({ data: { ...v, rules, isPreset: true } });
      await audit(tx, admin, id ? "policy.update" : "policy.create", { type: "CancellationPolicy", id: p.id }, before, p);
      return p;
    });
    revalidateTag("units", { expire: 0 });
    revalidatePath("/admin/rates");
    return { id: saved.id };
  });
}

export async function deletePolicy(id: string) {
  return guarded("rates.edit", async (admin) => {
    const [units, s] = await Promise.all([db.unit.count({ where: { cancellationPolicyId: id } }), db.settings.findUnique({ where: { id: 1 }, select: { defaultCancellationId: true } })]);
    if (units || s?.defaultCancellationId === id) throw new ActionError("A residence or the business default uses this policy. Switch them first.");
    await db.$transaction(async (tx) => {
      const p = await tx.cancellationPolicy.delete({ where: { id } });
      await audit(tx, admin, "policy.delete", { type: "CancellationPolicy", id }, p);
    });
    revalidatePath("/admin/rates");
    return {};
  });
}

const seasonSchema = z
  .object({
    unitIds: z.array(z.string()).min(1, "Choose at least one residence"),
    name: z.string().trim().min(2).max(40),
    startDate: date,
    endDate: date,
    nightlyPaise: z.number().int().min(0).nullable(),
    weekendNightlyPaise: z.number().int().min(0).nullable(),
    minNights: z.number().int().min(1).max(60).nullable(),
    priority: z.number().int().min(0).max(100),
  })
  .refine((v) => v.endDate > v.startDate, { path: ["endDate"], message: "Ends before it starts" })
  .refine((v) => v.nightlyPaise != null || v.minNights != null, { path: ["nightlyPaise"], message: "Set a nightly rate or a minimum stay" });

/** Add the same season (Diwali, New Year…) to several residences at once. Owner only. */
export async function addSeasonToUnits(input: z.input<typeof seasonSchema>) {
  return guarded("rates.edit", async (admin) => {
    const parsed = seasonSchema.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0].message);
    const { unitIds, ...s } = parsed.data;
    const plans = await db.ratePlan.findMany({ where: { unitId: { in: unitIds } }, select: { id: true, unitId: true } });
    if (plans.length !== unitIds.length) throw new ActionError("Some residences have no rates yet. Set their nightly rate under Properties → Pricing first.");
    await db.$transaction(async (tx) => {
      await tx.seasonalRate.createMany({ data: plans.map((p) => ({ ratePlanId: p.id, ...s, startDate: new Date(`${s.startDate}T00:00:00Z`), endDate: new Date(`${s.endDate}T00:00:00Z`) })) });
      await audit(tx, admin, "season.bulk_add", { type: "SeasonalRate", id: s.name }, undefined, parsed.data);
    });
    revalidateTag("units", { expire: 0 });
    for (const u of unitIds) revalidateTag(`unit:${u}`, { expire: 0 });
    revalidatePath("/admin/rates");
    return { count: plans.length };
  });
}
