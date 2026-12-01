"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { isOverlap } from "@/features/booking/hold";
import { ActionError } from "@/lib/action-result";
import { isISODate } from "@/lib/dates";
import { db } from "@/lib/db";
import { ensureFeed, regenerateExportToken, syncFeed } from "./ical";

const blockSchema = z
  .object({
    unitId: z.string().min(1),
    from: z.string().refine(isISODate, "Choose the first night"),
    to: z.string().refine(isISODate, "Choose the day it ends"),
    reason: z.enum(["OWNER_STAY", "MAINTENANCE", "DEEP_CLEAN", "OTHER"]),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.to > v.from, { path: ["to"], message: "The end must be after the start" });

/** Take nights off sale. The database refuses a block over an existing booking or block. */
export async function createBlock(input: z.input<typeof blockSchema>) {
  return guarded("blocks.edit", async (admin) => {
    const v = blockSchema.parse(input);
    try {
      await db.$transaction(async (tx) => {
        const b = await tx.blockedDate.create({ data: { unitId: v.unitId, startDate: new Date(`${v.from}T00:00:00Z`), endDate: new Date(`${v.to}T00:00:00Z`), reason: v.reason, note: v.note || null, createdById: admin.id } });
        await audit(tx, admin, "block.create", { type: "BlockedDate", id: b.id }, undefined, v);
      });
    } catch (e) {
      if (isOverlap(e)) throw new ActionError("Those dates overlap a booking or another block on this residence.");
      throw e;
    }
    revalidatePath("/admin/calendar");
    return {};
  });
}

export async function deleteBlock(id: string) {
  return guarded("blocks.edit", async (admin) => {
    await db.$transaction(async (tx) => {
      const b = await tx.blockedDate.findUnique({ where: { id } });
      if (!b) throw new ActionError("That block is already gone.");
      await tx.blockedDate.delete({ where: { id } });
      await audit(tx, admin, "block.delete", { type: "BlockedDate", id }, b);
    });
    revalidatePath("/admin/calendar");
    return {};
  });
}

/** Create the residence's export link (first time) or replace it (if it leaked). */
export async function exportLink(unitId: string, regenerate = false) {
  return guarded("channels.edit", async (admin) => {
    const f = regenerate ? await regenerateExportToken(unitId) : await ensureFeed(unitId);
    if (regenerate) await db.$transaction((tx) => audit(tx, admin, "ical.regenerate", { type: "Unit", id: unitId }));
    revalidatePath("/admin/calendar");
    return { token: f.exportToken };
  });
}

const importSchema = z.object({
  url: z.union([z.literal(""), z.url("Paste the full https:// link")]),
  label: z.string().trim().max(40).optional(),
});

/** Set (or clear) the other channel's calendar link for a residence, and sync it now. */
export async function saveImport(unitId: string, input: z.input<typeof importSchema>) {
  return guarded("channels.edit", async (admin) => {
    const v = importSchema.parse(input);
    await ensureFeed(unitId);
    await db.$transaction(async (tx) => {
      await tx.iCalFeed.update({ where: { unitId }, data: { importUrl: v.url || null, importLabel: v.label || null, lastError: null } });
      if (!v.url) await tx.blockedDate.deleteMany({ where: { unitId, reason: "ICAL" } });
      await audit(tx, admin, "ical.import_set", { type: "Unit", id: unitId }, undefined, { url: v.url ? new URL(v.url).host : null, label: v.label });
    });
    let result = { imported: 0, removed: 0, conflicts: [] as string[] };
    if (v.url) {
      try {
        result = await syncFeed(unitId);
      } catch (e) {
        throw new ActionError(`Saved, but the first sync failed: ${e instanceof Error ? e.message : e}`);
      }
    }
    revalidatePath("/admin/calendar");
    return result;
  });
}

export async function syncNow(unitId: string) {
  return guarded("channels.edit", async () => {
    try {
      const r = await syncFeed(unitId);
      revalidatePath("/admin/calendar");
      return r;
    } catch (e) {
      revalidatePath("/admin/calendar");
      throw new ActionError(e instanceof Error ? e.message : String(e));
    }
  });
}
