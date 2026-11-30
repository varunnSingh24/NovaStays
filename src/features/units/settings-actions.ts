"use server";

/**
 * Property changes that apply immediately (not via drafts): pricing and floor plans.
 * Pricing affects quotes, not page copy, and is OWNER-only.
 */
import { z } from "zod";
import { audit } from "@/features/audit/log";
import { AuthError, assertAdmin } from "@/features/auth/guards";
import { PlanError, parseFloorPlan } from "@/features/floorplans/svg";
import { ActionError, type ActionResult } from "@/lib/action-result";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { pricingSchema, toPaise, type PricingInput } from "./pricing";
import { revalidateUnit } from "./revalidate";

async function guarded<T extends object>(action: string, fn: (admin: Awaited<ReturnType<typeof assertAdmin>>) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const admin = await assertAdmin(action);
    return { ok: true, ...(await fn(admin)) };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.code === "ROLE_TOO_LOW" ? "Only the owner can do that." : "Your session has ended. Sign in again." };
    if (e instanceof ActionError) return { ok: false, error: e.message, ...e.extra };
    console.error(`[${action}]`, e);
    return { ok: false, error: "Something went wrong. Nothing was changed." };
  }
}

export async function savePricing(unitId: string, input: PricingInput) {
  return guarded("rates.edit", async (admin) => {
    const parsed = pricingSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ||= i.message;
      throw new ActionError("Some prices need attention.", { fieldErrors });
    }
    const p = parsed.data;
    await db.$transaction(async (tx) => {
      const unit = await tx.unit.findUniqueOrThrow({ where: { id: unitId }, include: { ratePlan: { include: { seasons: true } } } });
      const plan = {
        baseNightlyPaise: toPaise(p.baseNightly)!,
        weekendNightlyPaise: toPaise(p.weekendNightly),
        weekendNights: p.weekendNights,
        minNights: p.minNights,
        maxNights: p.maxNights,
        cleaningFeePaise: toPaise(p.cleaningFee)!,
        extraGuestPaise: toPaise(p.extraGuest)!,
        depositPaise: toPaise(p.deposit)!,
      };
      const saved = await tx.ratePlan.upsert({ where: { unitId }, create: { unitId, ...plan }, update: plan });
      await tx.seasonalRate.deleteMany({ where: { ratePlanId: saved.id } });
      await tx.seasonalRate.createMany({
        data: p.seasons.map((s) => ({
          ratePlanId: saved.id,
          name: s.name,
          startDate: new Date(s.startDate),
          endDate: new Date(s.endDate),
          nightlyPaise: toPaise(s.nightly),
          weekendNightlyPaise: toPaise(s.weekendNightly),
          minNights: s.minNights,
          priority: s.priority,
        })),
      });
      // Saving the pricing form confirms these values, even when they're zero (e.g. no deposit).
      const confirmed = new Set(["cleaningFee", "extraGuestFee", "deposit", "minNights", ...(plan.baseNightlyPaise > 0 ? ["rates"] : [])]);
      await tx.unit.update({ where: { id: unitId }, data: { placeholderFields: unit.placeholderFields.filter((f) => !confirmed.has(f)) } });
      await audit(tx, admin, "unit.pricing", { type: "Unit", id: unitId }, unit.ratePlan, { ...plan, seasons: p.seasons });
    });
    revalidateUnit(unitId);
    return {};
  });
}

export async function uploadFloorPlan(unitId: string, form: FormData) {
  return guarded("units.edit", async (admin) => {
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose an SVG file.");
    if (file.size > 2_000_000) throw new ActionError("That SVG is over 2 MB. Simplify it in your design tool and export again.");
    let parsed;
    try {
      parsed = parseFloorPlan(await file.text());
    } catch (e) {
      if (e instanceof PlanError) throw new ActionError(e.message);
      throw new ActionError("We couldn't read that SVG.");
    }
    const key = `floorplans/${unitId}/${Date.now()}.svg`;
    await storage().put("originals", key, Buffer.from(parsed.markup), { contentType: "image/svg+xml", cacheControl: "60" });
    const plan = await db.$transaction(async (tx) => {
      await tx.floorPlan.updateMany({ where: { unitId }, data: { isActive: false } });
      const fp = await tx.floorPlan.create({
        data: { unitId, svgKey: key, svgMarkup: parsed.markup, rooms: parsed.rooms, isActive: true },
      });
      await audit(tx, admin, "unit.floorplan.upload", { type: "FloorPlan", id: fp.id }, undefined, { rooms: parsed.rooms.map((r) => r.label) });
      return fp;
    });
    revalidateUnit(unitId);
    return { id: plan.id, rooms: parsed.rooms.length };
  });
}

const hotspotSchema = z.object({ roomLabel: z.string().min(1).max(40), x: z.number(), y: z.number(), photoId: z.string().nullable() });

export async function saveHotspots(floorPlanId: string, hotspots: z.infer<typeof hotspotSchema>[], scale: { metresPerUnit: number; wallHeightM: number }) {
  return guarded("units.edit", async (admin) => {
    const list = z.array(hotspotSchema).max(40).parse(hotspots);
    const s = z.object({ metresPerUnit: z.number().positive().max(10), wallHeightM: z.number().min(2).max(8) }).parse(scale);
    const fp = await db.$transaction(async (tx) => {
      const plan = await tx.floorPlan.update({ where: { id: floorPlanId }, data: s });
      await tx.floorPlanHotspot.deleteMany({ where: { floorPlanId } });
      await tx.floorPlanHotspot.createMany({ data: list.map((h) => ({ ...h, floorPlanId })) });
      await audit(tx, admin, "unit.floorplan.hotspots", { type: "FloorPlan", id: floorPlanId }, undefined, { count: list.length, ...s });
      return plan;
    });
    revalidateUnit(fp.unitId);
    return {};
  });
}

const amenitySchema = z.object({ name: z.string().trim().min(2).max(60), group: z.string().trim().min(2).max(30) });

/** Add an amenity to the master list (available to every property). */
export async function createAmenity(input: { name: string; group: string }) {
  return guarded("units.edit", async (admin) => {
    const a = amenitySchema.parse(input);
    const existing = await db.amenity.findFirst({ where: { name: { equals: a.name, mode: "insensitive" } } });
    if (existing) return { id: existing.id, name: existing.name, group: existing.group };
    const created = await db.$transaction(async (tx) => {
      const c = await tx.amenity.create({ data: { ...a, isCustom: true } });
      await audit(tx, admin, "amenity.create", { type: "Amenity", id: c.id }, undefined, a);
      return c;
    });
    return { id: created.id, name: created.name, group: created.group };
  });
}
