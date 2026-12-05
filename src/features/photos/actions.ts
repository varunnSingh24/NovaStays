"use server";

import { after } from "next/server";
import { z } from "zod";
import { audit } from "@/features/audit/log";
import { AuthError, assertAdmin, type AdminContext } from "@/features/auth/guards";
import { revalidateUnit } from "@/features/units/revalidate";
import { ActionError, type ActionResult } from "@/lib/action-result";
import { db } from "@/lib/db";
import { storage, type UploadTarget } from "@/lib/storage";
import { enqueue } from "@/features/jobs/queue";
import { enqueuePhoto } from "./jobs";
import { originalKey } from "./keys";
import { CATEGORIES, TIMES } from "./meta";
import { processQueuedPhotos } from "./run";
import { acceptedByName } from "./sniff";
import { reportError } from "@/features/monitoring/report";

const MAX_BYTES = 50 * 1024 * 1024;

async function run<T extends object>(action: string, fn: (admin: AdminContext) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const admin = await assertAdmin(action);
    return { ok: true, ...(await fn(admin)) };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.code === "ROLE_TOO_LOW" ? "Only the owner can do that." : "Your session has ended. Sign in again." };
    if (e instanceof ActionError) return { ok: false, error: e.message, ...e.extra };
    if (e instanceof z.ZodError) return { ok: false, error: "That request wasn't valid." };
    reportError(e, `photos.${action}`);
    return { ok: false, error: "Something went wrong. Nothing was changed." };
  }
}

const extOf = (name: string) => {
  const e = name.split(".").pop()?.toLowerCase() ?? "jpg";
  return e === "jpeg" ? "jpg" : e === "heif" ? "heic" : ["jpg", "png", "webp", "heic"].includes(e) ? e : "jpg";
};
const revisionOf = (key: string) => Number(key.match(/original-(\d+)\./)?.[1] ?? 0);

function kick() {
  after(() => processQueuedPhotos());
}

// ── upload handshake ─────────────────────────────────────────────────────────

const fileSchema = z.object({
  name: z.string().min(1).max(200),
  size: z.number().int().positive(),
  type: z.string().max(80),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});

/**
 * Step 1: create a row per file and hand back where the browser should upload it.
 * The bytes go straight to storage. They never touch this server.
 */
export async function startUploads(unitId: string | null, files: z.infer<typeof fileSchema>[]) {
  return run("photos.upload", async (admin) => {
    const list = z.array(fileSchema).min(1).max(60).parse(files);
    for (const f of list) {
      if (!acceptedByName(f.name, f.type)) throw new ActionError(`${f.name}: only JPG, PNG, HEIC and WebP photos.`);
      if (f.size > MAX_BYTES) throw new ActionError(`${f.name} is over 50 MB.`);
    }
    if (unitId && !(await db.unit.findUnique({ where: { id: unitId }, select: { id: true } }))) throw new ActionError("That property no longer exists.");

    const hashes = list.map((f) => f.sha256).filter(Boolean) as string[];
    const dupes = hashes.length
      ? await db.photo.findMany({ where: { sha256: { in: hashes }, deletedAt: null, unitId }, select: { sha256: true, originalName: true } })
      : [];
    const hasHero = unitId ? (await db.photo.count({ where: { unitId, category: "HERO", deletedAt: null } })) > 0 : true;
    const max = await db.photo.aggregate({ where: { unitId }, _max: { sortOrder: true } });

    const out: { photoId: string; name: string; target: UploadTarget; duplicateOf: string | null }[] = [];
    await db.$transaction(async (tx) => {
      for (const [i, f] of list.entries()) {
        const photo = await tx.photo.create({
          data: {
            unitId,
            originalKey: `pending-${crypto.randomUUID()}`,
            originalName: f.name,
            mimeType: f.type || "application/octet-stream",
            bytes: f.size,
            sha256: f.sha256,
            // The first upload to a property with no hero becomes its hero; the rest start as rooms.
            category: unitId ? (!hasHero && i === 0 ? "HERO" : "ROOM") : "BRAND",
            sortOrder: (max._max.sortOrder ?? 0) + i + 1,
            status: "UPLOADING",
            uploadedById: admin.id,
          },
        });
        const key = originalKey(photo.id, 0, extOf(f.name));
        await tx.photo.update({ where: { id: photo.id }, data: { originalKey: key } });
        out.push({
          photoId: photo.id,
          name: f.name,
          target: await storage().uploadTarget("originals", key, f.type || "image/jpeg"),
          duplicateOf: dupes.find((d) => d.sha256 === f.sha256)?.originalName ?? null,
        });
      }
      await audit(tx, admin, "photo.upload.start", { type: unitId ? "Unit" : "Brand", id: unitId ?? "brand" }, undefined, { files: list.length });
    });
    return { uploads: out };
  });
}

/** Step 2: the browser says the file landed. We check it's really there, then queue processing. */
export async function completeUpload(photoId: string) {
  return run("photos.upload", async () => {
    const photo = await db.photo.findUnique({ where: { id: photoId } });
    if (!photo || photo.deletedAt) throw new ActionError("That photo no longer exists.");
    const stat = await storage().stat("originals", photo.originalKey);
    if (!stat || stat.size === 0) throw new ActionError(`${photo.originalName} didn't finish uploading. Try again.`);
    await db.$transaction(async (tx) => {
      await tx.photo.update({ where: { id: photoId }, data: { status: "PROCESSING", bytes: stat.size, error: null } });
      await enqueuePhoto(tx, photoId, photo.variantVersion, revisionOf(photo.originalKey));
    });
    kick();
    return {};
  });
}

/** The browser gave up on an upload (cancelled, or failed after retries): remove the empty row. */
export async function abandonUpload(photoId: string) {
  return run("photos.upload", async () => {
    await db.photo.deleteMany({ where: { id: photoId, status: "UPLOADING" } });
    return {};
  });
}

export async function retryPhoto(photoId: string) {
  return run("photos.upload", async (admin) => {
    await db.$transaction(async (tx) => {
      await tx.photo.update({ where: { id: photoId }, data: { status: "PROCESSING", error: null } });
      await tx.$executeRaw`DELETE FROM "Job" WHERE payload->>'photoId' = ${photoId} AND status = 'FAILED'`;
      await enqueue(tx, "PROCESS_PHOTO", { photoId }, { dedupeKey: `photo:${photoId}:retry:${Date.now()}`, maxAttempts: 4 });
      await audit(tx, admin, "photo.retry", { type: "Photo", id: photoId });
    });
    kick();
    return {};
  });
}

// ── replace ──────────────────────────────────────────────────────────────────

/** Replace the file but keep the photo's place, category, labels, alt text and focal point. */
export async function startReplace(photoId: string, file: z.infer<typeof fileSchema>) {
  return run("photos.upload", async () => {
    const f = fileSchema.parse(file);
    if (!acceptedByName(f.name, f.type)) throw new ActionError("Only JPG, PNG, HEIC and WebP photos.");
    if (f.size > MAX_BYTES) throw new ActionError(`${f.name} is over 50 MB.`);
    const photo = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    const key = originalKey(photoId, revisionOf(photo.originalKey) + 1, extOf(f.name));
    return { key, target: await storage().uploadTarget("originals", key, f.type || "image/jpeg") };
  });
}

export async function completeReplace(photoId: string, key: string, name: string) {
  return run("photos.upload", async (admin) => {
    const photo = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    if (!key.startsWith(`${photoId}/original-`)) throw new ActionError("That upload doesn't belong to this photo.");
    const stat = await storage().stat("originals", key);
    if (!stat) throw new ActionError("The new file didn't finish uploading. Try again.");
    const version = photo.variantVersion + 1;
    await db.$transaction(async (tx) => {
      await tx.photo.update({
        where: { id: photoId },
        data: { originalKey: key, originalName: name, bytes: stat.size, variantVersion: version, status: "PROCESSING", error: null },
      });
      await enqueuePhoto(tx, photoId, version, revisionOf(key));
      await audit(tx, admin, "photo.replace", { type: "Photo", id: photoId }, { originalName: photo.originalName }, { originalName: name });
    });
    await storage().remove("originals", [photo.originalKey]).catch(() => undefined);
    kick();
    return {};
  });
}

// ── edit ─────────────────────────────────────────────────────────────────────

const patchSchema = z
  .object({
    category: z.enum(CATEGORIES),
    roomLabel: z.string().trim().max(40).transform((v) => v || null).nullable(),
    timeOfDay: z.enum(TIMES).nullable(),
    altText: z.string().trim().max(250).transform((v) => v || null).nullable(),
    caption: z.string().trim().max(200).transform((v) => v || null).nullable(),
    focalX: z.number().min(0).max(1),
    focalY: z.number().min(0).max(1),
  })
  .partial();

export async function updatePhoto(photoId: string, patch: z.input<typeof patchSchema>) {
  return run("photos.edit", async (admin) => {
    const data = patchSchema.parse(patch);
    const before = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    await db.$transaction(async (tx) => {
      await tx.photo.update({ where: { id: photoId }, data });
      await audit(tx, admin, "photo.edit", { type: "Photo", id: photoId },
        Object.fromEntries(Object.keys(data).map((k) => [k, before[k as keyof typeof before]])), data);
    });
    revalidateUnit(before.unitId);
    return {};
  });
}

export async function setCover(photoId: string) {
  return run("photos.edit", async (admin) => {
    const photo = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    if (photo.status !== "READY") throw new ActionError("Wait until the photo has finished processing.");
    if (!photo.unitId) throw new ActionError("Brand photos don't have a cover.");
    await db.$transaction(async (tx) => {
      await tx.photo.updateMany({ where: { unitId: photo.unitId, isCover: true }, data: { isCover: false } });
      await tx.photo.update({ where: { id: photoId }, data: { isCover: true } });
      await audit(tx, admin, "photo.cover", { type: "Photo", id: photoId });
    });
    revalidateUnit(photo.unitId);
    return {};
  });
}

/** New order across categories: dragging between groups changes category. */
export async function reorderPhotos(unitId: string | null, groups: Record<string, string[]>) {
  return run("photos.edit", async (admin) => {
    const parsed = z.record(z.enum(CATEGORIES), z.array(z.string()).max(500)).parse(groups);
    const ids = Object.values(parsed).flat();
    const owned = await db.photo.count({ where: { id: { in: ids }, unitId } });
    if (owned !== ids.length) throw new ActionError("Some photos moved elsewhere. Refresh and try again.");
    await db.$transaction(async (tx) => {
      let n = 0;
      for (const [category, list] of Object.entries(parsed)) {
        for (const id of list) await tx.photo.update({ where: { id }, data: { category: category as (typeof CATEGORIES)[number], sortOrder: ++n } });
      }
      await audit(tx, admin, "photo.reorder", { type: unitId ? "Unit" : "Brand", id: unitId ?? "brand" }, undefined, parsed);
    });
    revalidateUnit(unitId);
    return {};
  });
}

// ── where a photo is used (delete guard) ─────────────────────────────────────

export type Usage = { kind: "cover" | "og" | "chapter" | "hotspot"; label: string };

async function usagesOf(photoIds: string[]) {
  const [photos, ogs, chapters, hotspots] = await Promise.all([
    db.photo.findMany({ where: { id: { in: photoIds } }, select: { id: true, isCover: true, unitId: true } }),
    db.unit.findMany({ where: { ogPhotoId: { in: photoIds } }, select: { ogPhotoId: true, name: true } }),
    db.homeChapterPhoto.findMany({ where: { photoId: { in: photoIds } }, select: { photoId: true, chapterKey: true } }),
    db.floorPlanHotspot.findMany({ where: { photoId: { in: photoIds } }, select: { photoId: true, roomLabel: true } }),
  ]);
  const map = new Map<string, Usage[]>();
  const add = (id: string, u: Usage) => map.set(id, [...(map.get(id) ?? []), u]);
  for (const p of photos) if (p.isCover) add(p.id, { kind: "cover", label: "Cover photo" });
  for (const o of ogs) add(o.ogPhotoId!, { kind: "og", label: `Share image for ${o.name}` });
  for (const c of chapters) add(c.photoId, { kind: "chapter", label: `Homepage: ${c.chapterKey.toLowerCase().replace("_", " ")}` });
  for (const h of hotspots) add(h.photoId!, { kind: "hotspot", label: `Floor plan hotspot: ${h.roomLabel}` });
  return map;
}

/**
 * Soft delete (Trash, 30 days). If a photo is in use, nothing is deleted until a
 * replacement is chosen for each one; the replacement takes over every use.
 */
export async function deletePhotos(photoIds: string[], replacements: Record<string, string> = {}) {
  return run("photos.delete", async (admin) => {
    const ids = z.array(z.string()).min(1).max(500).parse(photoIds);
    const usage = await usagesOf(ids);
    const needing = ids.filter((id) => usage.has(id) && !replacements[id]);
    if (needing.length) {
      return { deleted: 0, needsReplacement: needing.map((id) => ({ photoId: id, usages: usage.get(id)! })) };
    }
    const photos = await db.photo.findMany({ where: { id: { in: ids } }, select: { id: true, unitId: true } });
    await db.$transaction(async (tx) => {
      for (const [from, to] of Object.entries(replacements)) {
        if (!ids.includes(from)) continue;
        const target = await tx.photo.findUniqueOrThrow({ where: { id: to } });
        if (target.status !== "READY" || target.deletedAt || ids.includes(to)) throw new ActionError("Choose a replacement that's ready and not being deleted.");
        const u = usage.get(from) ?? [];
        if (u.some((x) => x.kind === "cover")) {
          await tx.photo.updateMany({ where: { unitId: target.unitId, isCover: true }, data: { isCover: false } });
          await tx.photo.update({ where: { id: to }, data: { isCover: true } });
        }
        await tx.unit.updateMany({ where: { ogPhotoId: from }, data: { ogPhotoId: to } });
        await tx.homeChapterPhoto.updateMany({ where: { photoId: from }, data: { photoId: to } });
        await tx.floorPlanHotspot.updateMany({ where: { photoId: from }, data: { photoId: to } });
      }
      await tx.photo.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date(), isCover: false } });
      await audit(tx, admin, "photo.trash", { type: "Photo", id: ids.join(",").slice(0, 200) }, undefined, { ids, replacements });
    });
    for (const unitId of new Set(photos.map((p) => p.unitId))) revalidateUnit(unitId);
    return { deleted: ids.length, needsReplacement: [] as { photoId: string; usages: Usage[] }[] };
  });
}

export async function restorePhotos(photoIds: string[]) {
  return run("photos.delete", async (admin) => {
    const ids = z.array(z.string()).min(1).max(500).parse(photoIds);
    const photos = await db.photo.findMany({ where: { id: { in: ids } }, select: { unitId: true } });
    await db.$transaction(async (tx) => {
      await tx.photo.updateMany({ where: { id: { in: ids } }, data: { deletedAt: null } });
      await audit(tx, admin, "photo.restore", { type: "Photo", id: ids.join(",").slice(0, 200) }, undefined, { ids });
    });
    for (const unitId of new Set(photos.map((p) => p.unitId))) revalidateUnit(unitId);
    return {};
  });
}

/** OWNER only, from Trash: remove the files and the row for good. */
export async function purgePhoto(photoId: string) {
  return run("photos.delete", async (admin) => {
    const photo = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    if (!photo.deletedAt) throw new ActionError("Move the photo to Trash first.");
    const variants = await storage().list("photos", `${photoId}/`);
    await db.$transaction(async (tx) => {
      await tx.photo.delete({ where: { id: photoId } });
      await audit(tx, admin, "photo.purge", { type: "Photo", id: photoId }, { originalName: photo.originalName });
    });
    await storage().remove("originals", [photo.originalKey]).catch((e) => reportError(e, "purge.photo"));
    if (variants.length) await storage().remove("photos", variants).catch((e) => reportError(e, "purge.photo"));
    return {};
  });
}

// ── bulk ─────────────────────────────────────────────────────────────────────

export async function bulkMovePhotos(photoIds: string[], to: { category?: (typeof CATEGORIES)[number]; unitId?: string | null }) {
  return run("photos.edit", async (admin) => {
    const ids = z.array(z.string()).min(1).max(500).parse(photoIds);
    const photos = await db.photo.findMany({ where: { id: { in: ids } }, select: { id: true, unitId: true } });
    const moving = to.unitId !== undefined && photos.some((p) => p.unitId !== to.unitId);
    if (moving) {
      const usage = await usagesOf(ids);
      const used = ids.filter((id) => (usage.get(id) ?? []).some((u) => u.kind !== "chapter"));
      if (used.length) throw new ActionError(`${used.length} of these is a cover, share image or hotspot. Change that first.`);
      if (to.unitId && !(await db.unit.findUnique({ where: { id: to.unitId }, select: { id: true } }))) throw new ActionError("That property no longer exists.");
    }
    await db.$transaction(async (tx) => {
      const max = moving ? await tx.photo.aggregate({ where: { unitId: to.unitId ?? null }, _max: { sortOrder: true } }) : null;
      for (const [i, id] of ids.entries()) {
        await tx.photo.update({
          where: { id },
          data: {
            ...(to.category ? { category: to.category } : {}),
            ...(moving ? { unitId: to.unitId ?? null, isCover: false, sortOrder: (max?._max.sortOrder ?? 0) + i + 1, ...(to.unitId === null ? { category: "BRAND" as const } : {}) } : {}),
          },
        });
      }
      await audit(tx, admin, "photo.bulk-move", { type: "Photo", id: ids.join(",").slice(0, 200) }, undefined, { ids, to });
    });
    for (const unitId of new Set([...photos.map((p) => p.unitId), to.unitId ?? null])) revalidateUnit(unitId);
    return {};
  });
}

export async function originalDownloadUrl(photoId: string) {
  return run("photos.edit", async () => {
    const photo = await db.photo.findUniqueOrThrow({ where: { id: photoId } });
    return { url: await storage().signedUrl("originals", photo.originalKey, 60, photo.originalName) };
  });
}

/** OWNER only. Regenerate every photo's variants, e.g. after changing sizes or quality. */
export async function reprocessAll() {
  return run("settings.edit", async (admin) => {
    const photos = await db.photo.findMany({ where: { deletedAt: null, status: { in: ["READY", "FAILED"] } }, select: { id: true, variantVersion: true, originalKey: true } });
    await db.$transaction(async (tx) => {
      for (const p of photos) {
        await tx.photo.update({ where: { id: p.id }, data: { variantVersion: p.variantVersion + 1, status: "PROCESSING", error: null } });
        await enqueuePhoto(tx, p.id, p.variantVersion + 1, revisionOf(p.originalKey));
      }
      await audit(tx, admin, "photo.reprocess-all", { type: "Photo", id: "*" }, undefined, { count: photos.length });
    });
    kick();
    return { queued: photos.length };
  });
}
