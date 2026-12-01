"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { ActionError } from "@/lib/action-result";
import { db } from "@/lib/db";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM, 24-hour");
const opt = (s: z.ZodString) => z.union([s, z.literal("")]).transform((v) => v || null);
const e164 = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "International format, e.g. +919876543210");
// 15 characters: state code, PAN, entity number, Z, checksum.
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const settingsSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  legalName: opt(z.string().trim().max(120)),
  addressLine: opt(z.string().trim().max(200)),
  city: opt(z.string().trim().max(80)),
  state: opt(z.string().trim().max(80)),
  postalCode: opt(z.string().trim().regex(/^\d{6}$/, "Six digits")),
  phone: z.union([e164, z.literal("")]).transform((v) => v || null),
  whatsapp: z.union([e164, z.literal("")]).transform((v) => v || null),
  email: z.union([z.email().trim().toLowerCase(), z.literal("")]).transform((v) => v || null),
  gstin: z.union([z.string().trim().toUpperCase().regex(GSTIN, "Not a valid GSTIN (15 characters, e.g. 29ABCDE1234F1Z5)"), z.literal("")]).transform((v) => v || null),
  defaultCheckInTime: time,
  defaultCheckOutTime: time,
  defaultCancellationId: opt(z.string()),
  idRetentionDays: z.coerce.number().int().min(1).max(365),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, "2–8 letters or digits"),
  notifyEmails: z.array(z.email().trim().toLowerCase()).max(5),
  notifyWhatsapps: z.array(e164).max(5),
  houseManualUrl: z.union([z.url(), z.literal("")]).transform((v) => v || null),
  instagram: z.union([z.url(), z.literal("")]).transform((v) => v || null),
});
export type SettingsInput = z.input<typeof settingsSchema>;

/**
 * Business details. Saving a field you've filled in clears its "Needs info"
 * flag, so it starts appearing on the site, invoices and messages. Owner only.
 */
export async function saveSettings(input: SettingsInput) {
  return guarded("settings.edit", async (admin) => {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors = Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message]));
      throw new ActionError("Check the highlighted fields.", { fieldErrors });
    }
    const v = parsed.data;
    if (v.defaultCancellationId && !(await db.cancellationPolicy.findUnique({ where: { id: v.defaultCancellationId }, select: { id: true } }))) throw new ActionError("Choose a cancellation policy from the list.");
    await db.$transaction(async (tx) => {
      const before = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      // Which "Needs info" flags this save settles.
      const known: Record<string, boolean> = {
        legalName: Boolean(v.legalName),
        address: Boolean(v.addressLine && v.state && v.postalCode),
        city: Boolean(v.city),
        phone: Boolean(v.phone),
        whatsapp: Boolean(v.whatsapp),
        email: Boolean(v.email),
        gstin: Boolean(v.gstin),
        checkInOut: true,
        defaultCancellation: Boolean(v.defaultCancellationId),
        idRetention: true,
        notifications: v.notifyEmails.length > 0 || v.notifyWhatsapps.length > 0,
      };
      const placeholderFields = before.placeholderFields.filter((f) => !known[f]);
      const { instagram, ...rest } = v;
      const after = await tx.settings.update({
        where: { id: 1 },
        data: {
          ...rest,
          stateCode: v.gstin ? v.gstin.slice(0, 2) : before.stateCode,
          socialLinks: { ...((before.socialLinks as object | null) ?? {}), instagram },
          placeholderFields,
        },
      });
      await audit(tx, admin, "settings.update", { type: "Settings", id: "1" }, before, after);
    });
    for (const t of ["settings", "units", "homepage"]) revalidateTag(t, { expire: 0 });
    revalidatePath("/admin", "layout");
    return {};
  });
}
