/**
 * Where each file in a bulk-import folder belongs, from its path alone. Pure.
 * Layout: docs in scripts/bulk-import.ts.
 */
import { basename, relative, sep } from "node:path";

export type ImportCategory = "HERO" | "ROOM" | "DETAIL" | "TIME_OF_DAY" | "FLOOR_PLAN" | "BRAND";
export type ImportTime = "DAWN" | "NOON" | "GOLDEN" | "NIGHT";

const CATEGORY_DIRS: Record<string, ImportCategory> = {
  hero: "HERO", heroes: "HERO", room: "ROOM", rooms: "ROOM", detail: "DETAIL", details: "DETAIL",
  "time-of-day": "TIME_OF_DAY", timeofday: "TIME_OF_DAY", "floor-plan": "FLOOR_PLAN", floorplan: "FLOOR_PLAN",
};
const TIMES: Record<string, ImportTime> = { dawn: "DAWN", morning: "DAWN", noon: "NOON", day: "NOON", golden: "GOLDEN", "golden-hour": "GOLDEN", sunset: "GOLDEN", night: "NIGHT", evening: "NIGHT" };
const IMAGE = /\.(jpe?g|png|webp|heic|heif)$/i;

export type Planned = { file: string; slug: string | null; category: ImportCategory; roomLabel: string | null; timeOfDay: ImportTime | null };

/** Work out where each file goes from its path. Pure, so it's unit-tested. */
export function planFile(root: string, file: string): Planned | { file: string; skip: string } {
  const parts = relative(root, file).split(sep);
  const name = basename(file);
  if (!IMAGE.test(name)) return { file, skip: "not a photo" };
  if (name.startsWith(".")) return { file, skip: "hidden file" };
  const [top, cat, sub] = parts.map((p) => p.trim());
  if (top.toLowerCase() === "brand") {
    return { file, slug: null, category: "BRAND", roomLabel: parts.length > 2 ? cat : null, timeOfDay: null };
  }
  const category = CATEGORY_DIRS[(cat ?? "").toLowerCase()];
  if (!category || parts.length < 3) return { file, skip: `put it in ${top}/hero, rooms, details, time-of-day or floor-plan` };
  const nested = parts.length > 3 ? sub : null;
  if (category === "TIME_OF_DAY") {
    const t = nested ? TIMES[nested.toLowerCase()] : undefined;
    if (!t) return { file, skip: "time-of-day photos go in a dawn, noon, golden or night folder" };
    return { file, slug: top, category, roomLabel: null, timeOfDay: t };
  }
  return { file, slug: top, category, roomLabel: nested, timeOfDay: null };
}

