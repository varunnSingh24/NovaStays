"use server";

/**
 * Admin → Homepage. Copy and photo changes are drafts: visible in the preview,
 * never on the public page until "Publish". Turning a chapter on or off and the
 * featured floor-plan residence apply at once (and say so in the UI).
 */
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/action-result";
import { db } from "@/lib/db";
import { CHAPTERS, CHAPTER_SLOTS, chapterSchemas, slotCapacity, type ChapterKey } from "./schema";

const keySchema = z.enum(CHAPTERS);
const refresh = () => revalidateTag("homepage", { expire: 0 });

function friendly(issues: z.ZodIssue[]) {
  const fieldErrors: Record<string, string> = {};
  for (const i of issues) {
    const path = i.path.join(".");
    fieldErrors[path] ??= i.code === "too_big" ? "That's too long." : i.code === "invalid_format" ? "Use a 24-hour time, like 06:10." : "Check this field.";
  }
  return fieldErrors;
}

/** Save a chapter's copy as a draft. No audit entry: drafts are noisy; publishing is recorded. */
export async function saveChapterDraft(key: ChapterKey, content: unknown) {
  return guarded("homepage.edit", async () => {
    const k = keySchema.parse(key);
    const parsed = chapterSchemas[k].safeParse(content);
    if (!parsed.success) throw new ActionError("Some fields need a look.", { fieldErrors: friendly(parsed.error.issues) });
    await db.homeChapter.upsert({
      where: { key: k },
      update: { draft: parsed.data as Prisma.InputJsonValue },
      create: { key: k, content: parsed.data as Prisma.InputJsonValue, draft: parsed.data as Prisma.InputJsonValue },
    });
    return {};
  });
}

/** Replace a chapter's photo slots (as a draft). `slots`: slot name → ordered photo ids. */
export async function saveChapterPhotos(key: ChapterKey, slots: Record<string, string[]>) {
  return guarded("homepage.edit", async () => {
    const k = keySchema.parse(key);
    const input = z.record(z.string(), z.array(z.string().min(1)).max(12)).parse(slots);
    const defs = CHAPTER_SLOTS[k] ?? [];
    if (!defs.length) throw new ActionError("This chapter doesn't take photos.");
    for (const [slot, ids] of Object.entries(input)) {
      const cap = slotCapacity(k, slot);
      if (!cap) throw new ActionError("Unknown photo slot.");
      if (ids.length > cap) throw new ActionError(cap === 1 ? "That slot holds one photo." : `That slot holds up to ${cap} photos.`);
      if (new Set(ids).size !== ids.length) throw new ActionError("The same photo is in a slot twice.");
    }
    const all = [...new Set(Object.values(input).flat())];
    const ok = await db.photo.count({ where: { id: { in: all }, status: "READY", deletedAt: null, OR: [{ unitId: null }, { unit: { deletedAt: null } }] } });
    if (ok !== all.length) throw new ActionError("One of those photos is no longer available. Reload and pick again.");

    await db.$transaction(async (tx) => {
      await tx.homeChapter.upsert({ where: { key: k }, update: { photosDraft: true }, create: { key: k, content: {}, photosDraft: true } });
      await tx.homeChapterPhoto.deleteMany({ where: { chapterKey: k, isDraft: true } });
      await tx.homeChapterPhoto.createMany({
        data: Object.entries(input).flatMap(([slot, ids]) => ids.map((photoId, i) => ({ chapterKey: k, slot, photoId, sortOrder: i, isDraft: true }))),
      });
    });
    return {};
  });
}

/** Show or hide a chapter on the live homepage. Immediate. */
export async function setChapterEnabled(key: ChapterKey, enabled: boolean) {
  return guarded("homepage.edit", async (admin) => {
    const k = keySchema.parse(key);
    const on = z.boolean().parse(enabled);
    await db.$transaction(async (tx) => {
      const before = await tx.homeChapter.findUnique({ where: { key: k }, select: { enabled: true } });
      await tx.homeChapter.upsert({ where: { key: k }, update: { enabled: on }, create: { key: k, content: {}, enabled: on } });
      await audit(tx, admin, on ? "homepage.chapter.show" : "homepage.chapter.hide", { type: "HomeChapter", id: k }, before, { enabled: on });
    });
    refresh();
    return {};
  });
}

/** Which residence's floor plan the homepage features. Immediate. */
export async function setFeaturedFloorPlan(unitId: string | null) {
  return guarded("homepage.edit", async (admin) => {
    const id = z.string().min(1).nullable().parse(unitId);
    if (id) {
      const has = await db.floorPlan.count({ where: { unitId: id, isActive: true, unit: { deletedAt: null } } });
      if (!has) throw new ActionError("That residence has no floor plan yet. Upload one on its Floor plan tab.");
    }
    await db.$transaction(async (tx) => {
      const before = await tx.homeChapter.findUnique({ where: { key: "FLOOR_PLAN" }, select: { featuredUnitId: true } });
      await tx.homeChapter.upsert({ where: { key: "FLOOR_PLAN" }, update: { featuredUnitId: id }, create: { key: "FLOOR_PLAN", content: {}, featuredUnitId: id } });
      await audit(tx, admin, "homepage.floorplan.feature", { type: "HomeChapter", id: "FLOOR_PLAN" }, before, { featuredUnitId: id });
    });
    refresh();
    return {};
  });
}

/** Make every draft (copy and photos) live. */
export async function publishHomepage() {
  return guarded("homepage.publish", async (admin) => {
    const published = await db.$transaction(async (tx) => {
      const rows = await tx.homeChapter.findMany({ where: { OR: [{ draft: { not: Prisma.DbNull } }, { photosDraft: true }] } });
      if (!rows.length) throw new ActionError("There's nothing new to publish.");
      const now = new Date();
      for (const r of rows) {
        if (r.photosDraft) {
          await tx.homeChapterPhoto.deleteMany({ where: { chapterKey: r.key, isDraft: false } });
          await tx.homeChapterPhoto.updateMany({ where: { chapterKey: r.key, isDraft: true }, data: { isDraft: false } });
        }
        await tx.homeChapter.update({
          where: { key: r.key },
          data: {
            ...(r.draft != null ? { content: r.draft as Prisma.InputJsonValue } : {}),
            draft: Prisma.DbNull,
            photosDraft: false,
            publishedAt: now,
          },
        });
        await audit(tx, admin, "homepage.publish", { type: "HomeChapter", id: r.key }, r.draft != null ? r.content : undefined, {
          ...(r.draft != null ? { content: r.draft } : {}),
          ...(r.photosDraft ? { photos: "replaced" } : {}),
        });
      }
      return rows.map((r) => r.key);
    });
    refresh();
    return { published };
  });
}

/** Throw away every unpublished change. */
export async function discardHomepageDrafts() {
  return guarded("homepage.edit", async (admin) => {
    await db.$transaction(async (tx) => {
      const rows = await tx.homeChapter.findMany({ where: { OR: [{ draft: { not: Prisma.DbNull } }, { photosDraft: true }] }, select: { key: true } });
      await tx.homeChapterPhoto.deleteMany({ where: { isDraft: true } });
      await tx.homeChapter.updateMany({ data: { draft: Prisma.DbNull, photosDraft: false } });
      if (rows.length) await audit(tx, admin, "homepage.discard", { type: "HomeChapter", id: "*" }, undefined, { chapters: rows.map((r) => r.key) });
    });
    return {};
  });
}
