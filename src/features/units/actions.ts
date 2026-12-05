"use server";

import { Prisma } from "@/generated/prisma/client";
import type { UnitStatus } from "@/generated/prisma/enums";
import { audit } from "@/features/audit/log";
import { AuthError, assertAdmin, type AdminContext } from "@/features/auth/guards";
import { enqueuePhoto } from "@/features/photos/jobs";
import { originalKey } from "@/features/photos/keys";
import { ActionError, type ActionResult } from "@/lib/action-result";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { after } from "next/server";
import { processQueuedPhotos } from "@/features/photos/run";
import { activeBookings, applyDraft, loadUnit, publishFacts, readDraft, renumber, slugAvailable, unitEditInclude, type ActiveBooking } from "./data";
import { diffDraft, draftSchema, publishBlockers, slugify, type UnitDraft } from "./editable";
import { revalidateUnit } from "./revalidate";
import { reportError } from "@/features/monitoring/report";

// ── plumbing ─────────────────────────────────────────────────────────────────

async function run<T extends object>(
  action: string | undefined,
  fn: (admin: AdminContext) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const admin = await assertAdmin(action);
    return { ok: true, ...(await fn(admin)) };
  } catch (e) {
    if (e instanceof AuthError) {
      return { ok: false, error: e.code === "ROLE_TOO_LOW" ? "Only the owner can do that." : "Your session has ended. Sign in again." };
    }
    if (e instanceof ActionError) return { ok: false, error: e.message, ...e.extra };
    reportError(e, `units.${action ?? "action"}`);
    return { ok: false, error: "Something went wrong. Nothing was changed." };
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const bookingList = (b: ActiveBooking[]) =>
  b.map((x) => ({ code: x.code, checkIn: iso(x.checkIn), checkOut: iso(x.checkOut), guest: x.guest.fullName, status: x.status }));

async function lockUnit(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Unit" WHERE id = ${id} FOR UPDATE`;
  const unit = await tx.unit.findUnique({ where: { id }, include: unitEditInclude });
  if (!unit) throw new ActionError("That property no longer exists.");
  return unit;
}

async function uniqueSlug(base: string, tx: Prisma.TransactionClient | typeof db = db) {
  for (let i = 1; i < 100; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (await slugAvailable(slug, "__new__", tx)) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// ── create ───────────────────────────────────────────────────────────────────

export async function createUnit() {
  return run("units.create", async (admin) => {
    const unit = await db.$transaction(async (tx) => {
      const slug = await uniqueSlug("new-residence", tx);
      const max = await tx.unit.aggregate({ _max: { sortOrder: true } });
      const u = await tx.unit.create({
        data: {
          slug,
          number: 0,
          name: "New residence",
          type: "OTHER",
          status: "DRAFT",
          sortOrder: (max._max.sortOrder ?? 0) + 1,
          maxGuests: 2,
          beds: 1,
          bathrooms: 1,
          placeholderFields: ["name", "type", "maxGuests", "bedrooms", "beds", "bathrooms", "areaSqft", "floor", "view",
            "signatureFeature", "tagline", "story", "specs", "houseRules", "location", "rates", "cleaningFee",
            "extraGuestFee", "deposit", "minNights", "photos"],
          ratePlan: { create: { baseNightlyPaise: 0 } },
          icalFeed: { create: { exportToken: crypto.randomUUID().replace(/-/g, "") } },
        },
      });
      await renumber(tx);
      await audit(tx, admin, "unit.create", { type: "Unit", id: u.id }, undefined, { slug });
      return u;
    });
    return { id: unit.id };
  });
}

// ── drafts (autosave) ────────────────────────────────────────────────────────

export async function saveDraft(unitId: string, values: UnitDraft) {
  return run("units.edit", async () => {
    const parsed = draftSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ||= i.message;
      throw new ActionError("Some fields need attention.", { fieldErrors });
    }
    const loaded = await loadUnit(unitId);
    if (!loaded) throw new ActionError("That property no longer exists.");
    if (parsed.data.slug && !(await slugAvailable(parsed.data.slug, unitId))) {
      throw new ActionError("That web address is taken.", { fieldErrors: { slug: "Another property uses this address." } });
    }
    // Store only what differs from live, so undoing an edit removes it from the draft.
    const draft = diffDraft(loaded.live, { ...loaded.draft, ...parsed.data }, loaded.unit.placeholderFields);
    const empty = Object.keys(draft).length === 0;
    const savedAt = new Date();
    await db.unit.update({
      where: { id: unitId },
      data: { draft: empty ? Prisma.DbNull : (draft as Prisma.InputJsonValue), draftUpdatedAt: empty ? null : savedAt },
    });
    return { savedAt: savedAt.toISOString(), pending: Object.keys(draft) };
  });
}

export async function discardDraft(unitId: string) {
  return run("units.edit", async (admin) => {
    await db.$transaction(async (tx) => {
      const unit = await lockUnit(tx, unitId);
      await tx.unit.update({ where: { id: unitId }, data: { draft: Prisma.DbNull, draftUpdatedAt: null } });
      await audit(tx, admin, "unit.draft.discard", { type: "Unit", id: unitId }, readDraft(unit));
    });
    return {};
  });
}

// ── publish / status ─────────────────────────────────────────────────────────

const LIVE: UnitStatus[] = ["PUBLISHED", "HIDDEN"];

/**
 * Apply any draft and optionally move to a new status, all or nothing.
 *  • Going live (Published/Hidden) requires the publish rules to pass.
 *  • Leaving live with upcoming bookings requires `confirmBookings`.
 */
export async function commitUnit(unitId: string, target: UnitStatus | "KEEP", confirmBookings = false) {
  return run("units.edit", async (admin) => {
    const result = await db.$transaction(async (tx) => {
      const unit = await lockUnit(tx, unitId);
      if (unit.deletedAt) throw new ActionError("Restore this property from Trash first.");
      const draft = readDraft(unit);
      const next = target === "KEEP" ? unit.status : target;

      if (draft.slug && !(await slugAvailable(draft.slug, unitId, tx))) throw new ActionError("That web address is taken.");
      const oldSlug = Object.keys(draft).length ? await applyDraft(tx, unit, draft) : null;

      if (LIVE.includes(next)) {
        const blockers = publishBlockers(await publishFacts(unitId, tx));
        if (blockers.length) throw new ActionError("Not ready to go live yet.", { blockers });
      }
      if (LIVE.includes(unit.status) && !LIVE.includes(next) && !confirmBookings) {
        const bookings = await activeBookings(unitId, tx);
        if (bookings.length) {
          throw new ActionError(`${bookings.length} upcoming booking${bookings.length > 1 ? "s" : ""} for this property.`, {
            bookings: bookingList(bookings),
          });
        }
      }
      if (next !== unit.status) {
        await tx.unit.update({
          where: { id: unitId },
          data: { status: next, publishedAt: next === "PUBLISHED" ? (unit.publishedAt ?? new Date()) : unit.publishedAt },
        });
      }
      await audit(tx, admin, next === unit.status ? "unit.publish-changes" : `unit.status.${next.toLowerCase()}`, { type: "Unit", id: unitId },
        { status: unit.status }, { status: next, changes: draft });
      return { status: next, oldSlug };
    });
    revalidateUnit(unitId);
    return result;
  });
}

// ── order ────────────────────────────────────────────────────────────────────

export async function reorderUnits(ids: string[]) {
  return run("units.reorder", async (admin) => {
    await db.$transaction(async (tx) => {
      for (const [i, id] of ids.entries()) await tx.unit.update({ where: { id }, data: { sortOrder: i + 1 } });
      await renumber(tx);
      await audit(tx, admin, "unit.reorder", { type: "Unit", id: "*" }, undefined, { order: ids });
    });
    revalidateUnit(null);
    return {};
  });
}

// ── duplicate ────────────────────────────────────────────────────────────────

/** Copies everything except bookings. Photos are copied from their originals and re-processed. */
export async function duplicateUnit(unitId: string) {
  return run("units.create", async (admin) => {
    const src = await db.unit.findUnique({
      where: { id: unitId },
      include: { ...unitEditInclude, photos: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } } },
    });
    if (!src) throw new ActionError("That property no longer exists.");

    const copy = await db.$transaction(async (tx) => {
      const slug = await uniqueSlug(slugify(`${src.slug}-copy`), tx);
      const { id: _i, slug: _s, createdAt: _c, updatedAt: _u, publishedAt: _p, ogPhotoId: _o, number: _n, ratePlan, amenities, places,
        cancellationPolicy, photos: _ph, draft, deletedAt: _d, cancellationPolicyId, ...fields } = src;
      void [_i, _s, _c, _u, _p, _o, _n, _ph, _d];
      const u = await tx.unit.create({
        data: {
          ...fields,
          slug,
          name: `${src.name} (copy)`,
          number: 0,
          status: "DRAFT",
          sortOrder: src.sortOrder + 1, // directly after the original
          story: (src.story ?? undefined) as Prisma.InputJsonValue | undefined,
          specs: (src.specs ?? undefined) as Prisma.InputJsonValue | undefined,
          houseRules: (src.houseRules ?? undefined) as Prisma.InputJsonValue | undefined,
          draft: (draft ?? undefined) as Prisma.InputJsonValue | undefined,
          cancellationPolicyId: cancellationPolicy?.isPreset ? cancellationPolicyId : null,
          ratePlan: ratePlan
            ? {
                create: {
                  baseNightlyPaise: ratePlan.baseNightlyPaise, weekendNightlyPaise: ratePlan.weekendNightlyPaise,
                  weekendNights: ratePlan.weekendNights, minNights: ratePlan.minNights, maxNights: ratePlan.maxNights,
                  cleaningFeePaise: ratePlan.cleaningFeePaise, extraGuestPaise: ratePlan.extraGuestPaise, depositPaise: ratePlan.depositPaise,
                  seasons: { create: ratePlan.seasons.map(({ id: _x, ratePlanId: _r, ...s }) => (void [_x, _r], s)) },
                },
              }
            : undefined,
          amenities: { create: amenities.map((a) => ({ amenityId: a.amenityId, note: a.note, sortOrder: a.sortOrder })) },
          places: { create: places.map(({ id: _x, unitId: _y, ...p }) => (void [_x, _y], p)) },
          icalFeed: { create: { exportToken: crypto.randomUUID().replace(/-/g, "") } },
        },
      });
      if (cancellationPolicy && !cancellationPolicy.isPreset) {
        const pid = `unit-${u.id}-policy`;
        await tx.cancellationPolicy.create({
          data: { id: pid, name: `${u.name} (custom)`, summary: cancellationPolicy.summary, rules: cancellationPolicy.rules as Prisma.InputJsonValue,
            refundsFees: cancellationPolicy.refundsFees, isPreset: false },
        });
        await tx.unit.update({ where: { id: u.id }, data: { cancellationPolicyId: pid } });
      }
      // Shift later units down one place, then renumber.
      await tx.unit.updateMany({ where: { sortOrder: { gt: src.sortOrder }, id: { not: u.id } }, data: { sortOrder: { increment: 1 } } });
      await renumber(tx);
      await audit(tx, admin, "unit.duplicate", { type: "Unit", id: u.id }, undefined, { from: src.id });
      return u;
    });

    // Photos: copy each original, then let the pipeline rebuild variants under the new ids.
    for (const p of src.photos) {
      const original = await storage().get("originals", p.originalKey).catch(() => null);
      if (!original) continue;
      const { id: _i, unitId: _u, createdAt: _c, updatedAt: _up, originalKey: _k, palette, widths: _w, ...rest } = p;
      void [_i, _u, _c, _up, _k, _w];
      const created = await db.photo.create({
        data: { ...rest, palette, unitId: copy.id, originalKey: `pending-${crypto.randomUUID()}`, status: "PROCESSING", widths: [], variantVersion: 1 },
      });
      const key = originalKey(created.id, 0, p.originalKey.split(".").pop() ?? "jpg");
      await storage().put("originals", key, original, { contentType: p.mimeType });
      await db.photo.update({ where: { id: created.id }, data: { originalKey: key } });
      await enqueuePhoto(db, created.id, 1);
    }
    if (src.photos.length) after(() => processQueuedPhotos());
    return { id: copy.id };
  });
}

// ── trash ────────────────────────────────────────────────────────────────────

export async function trashUnit(unitId: string, confirmBookings = false) {
  return run("units.delete", async (admin) => {
    await db.$transaction(async (tx) => {
      const unit = await lockUnit(tx, unitId);
      const bookings = await activeBookings(unitId, tx);
      if (bookings.length && !confirmBookings) {
        throw new ActionError(`${bookings.length} upcoming booking${bookings.length > 1 ? "s" : ""} for this property.`, {
          bookings: bookingList(bookings),
        });
      }
      await tx.unit.update({ where: { id: unitId }, data: { deletedAt: new Date() } });
      await renumber(tx);
      await audit(tx, admin, "unit.trash", { type: "Unit", id: unitId }, { status: unit.status }, { deletedAt: true });
    });
    revalidateUnit(unitId);
    return {};
  });
}

export async function restoreUnit(unitId: string) {
  return run("units.delete", async (admin) => {
    await db.$transaction(async (tx) => {
      const max = await tx.unit.aggregate({ where: { deletedAt: null }, _max: { sortOrder: true } });
      await tx.unit.update({ where: { id: unitId }, data: { deletedAt: null, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
      await renumber(tx);
      await audit(tx, admin, "unit.restore", { type: "Unit", id: unitId });
    });
    revalidateUnit(unitId);
    return {};
  });
}

/** OWNER only. The property must be in Trash, and its exact name typed to confirm. */
export async function purgeUnit(unitId: string, typedName: string) {
  return run("units.purge", async (admin) => {
    const unit = await db.unit.findUnique({ where: { id: unitId }, include: { photos: true, floorPlans: true } });
    if (!unit) throw new ActionError("That property no longer exists.");
    if (!unit.deletedAt) throw new ActionError("Move the property to Trash first.");
    if (typedName.trim() !== unit.name) throw new ActionError("The name doesn't match. Type it exactly as shown.");
    const bookings = await db.booking.count({ where: { unitId } });
    if (bookings) {
      throw new ActionError(`This property has ${bookings} booking record${bookings > 1 ? "s" : ""}, which are kept for your accounts and tax records. It can stay in Trash or be archived, but not permanently deleted.`);
    }

    const variantKeys = (await Promise.all(unit.photos.map((p) => storage().list("photos", `${p.id}/`)))).flat();
    await db.$transaction(async (tx) => {
      await tx.homeChapterPhoto.deleteMany({ where: { photoId: { in: unit.photos.map((p) => p.id) } } });
      await tx.unit.update({ where: { id: unitId }, data: { ogPhotoId: null } });
      await tx.photo.deleteMany({ where: { unitId } });
      await tx.unit.delete({ where: { id: unitId } });
      await audit(tx, admin, "unit.purge", { type: "Unit", id: unitId }, { name: unit.name, slug: unit.slug, photos: unit.photos.length });
    });
    // Files last: if this fails, the database is already consistent and the files are orphans, not dangling rows.
    await storage().remove("originals", unit.photos.map((p) => p.originalKey)).catch((e) => reportError(e, "purge.originals"));
    if (variantKeys.length) await storage().remove("photos", variantKeys).catch((e) => reportError(e, "purge.variants"));
    revalidateUnit(unitId);
    return {};
  });
}
