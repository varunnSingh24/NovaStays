import "server-only";
import { photoSrc } from "@/features/photos/keys";
import { db } from "@/lib/db";
import { CHAPTERS, CHAPTER_SLOTS, readContent, type ChapterKey } from "./schema";

/** A photo as the editor's picker shows it. */
export type PickPhoto = {
  id: string;
  thumb: string;
  alt: string | null;
  /** null = Brand library. */
  unitName: string | null;
  /** The residence isn't published, so the public homepage won't show this photo yet. */
  hiddenPublicly: boolean;
  category: string;
  timeOfDay: string | null;
  roomLabel: string | null;
};

export type EditorChapter = {
  key: ChapterKey;
  enabled: boolean;
  /** Draft if there is one, else the published content; always complete (defaults filled in). */
  content: unknown;
  hasDraft: boolean;
  publishedAt: string | null;
  /** slot name → ordered photo ids (draft set if the chapter's photos are in draft). */
  slots: Record<string, string[]>;
};

/** Everything Admin → Homepage needs, in one read. */
export async function loadHomepageEditor() {
  const [rows, slotRows, photos, plans] = await Promise.all([
    db.homeChapter.findMany(),
    db.homeChapterPhoto.findMany({ orderBy: { sortOrder: "asc" }, select: { chapterKey: true, slot: true, photoId: true, isDraft: true } }),
    db.photo.findMany({
      where: { status: "READY", deletedAt: null, OR: [{ unitId: null }, { unit: { deletedAt: null } }] },
      orderBy: [{ unitId: "asc" }, { sortOrder: "asc" }],
      select: {
        id: true, variantVersion: true, widths: true, altText: true, category: true, timeOfDay: true, roomLabel: true,
        unit: { select: { name: true, status: true } },
      },
    }),
    db.floorPlan.findMany({
      where: { isActive: true, unit: { deletedAt: null } },
      select: { unit: { select: { id: true, name: true, status: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const byKey = new Map(rows.map((r) => [r.key, r]));
  const chapters: EditorChapter[] = CHAPTERS.map((key) => {
    const row = byKey.get(key);
    const photosDraft = row?.photosDraft ?? false;
    const slots: Record<string, string[]> = {};
    for (const def of CHAPTER_SLOTS[key] ?? []) slots[def.slot] = [];
    for (const s of slotRows) {
      if (s.chapterKey !== key || s.isDraft !== photosDraft) continue;
      (slots[s.slot] ??= []).push(s.photoId);
    }
    return {
      key,
      enabled: row?.enabled ?? true,
      content: readContent(key, row?.draft ?? row?.content),
      hasDraft: row?.draft != null || photosDraft,
      publishedAt: row?.publishedAt?.toISOString() ?? null,
      slots,
    };
  });

  const library: PickPhoto[] = photos.map((p) => ({
    id: p.id,
    thumb: photoSrc(p, 320),
    alt: p.altText,
    unitName: p.unit?.name ?? null,
    hiddenPublicly: Boolean(p.unit && p.unit.status !== "PUBLISHED"),
    category: p.category,
    timeOfDay: p.timeOfDay,
    roomLabel: p.roomLabel,
  }));

  const seen = new Set<string>();
  const floorPlanUnits = plans
    .map((p) => p.unit)
    .filter((u) => !seen.has(u.id) && Boolean(seen.add(u.id)))
    .map((u) => ({ id: u.id, name: u.name, published: u.status === "PUBLISHED" }));

  return {
    chapters,
    library,
    floorPlanUnits,
    featuredUnitId: byKey.get("FLOOR_PLAN")?.featuredUnitId ?? null,
  };
}

export type HomepageEditorData = Awaited<ReturnType<typeof loadHomepageEditor>>;
