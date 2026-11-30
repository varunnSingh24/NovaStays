/**
 * Photo metadata helpers: alt-text suggestions and health checks. Pure, and
 * safe to import on the client.
 */
export const CATEGORIES = ["HERO", "ROOM", "DETAIL", "TIME_OF_DAY", "FLOOR_PLAN", "BRAND"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  HERO: "Hero",
  ROOM: "Rooms",
  DETAIL: "Details",
  TIME_OF_DAY: "Time of day",
  FLOOR_PLAN: "Floor plan",
  BRAND: "Brand",
};
export const CATEGORY_HINT: Record<Category, string> = {
  HERO: "Wide, striking, uncluttered. Opens the property page.",
  ROOM: "One set per room. Label each with its room.",
  DETAIL: "Close-ups: linen, marble, fittings, textures.",
  TIME_OF_DAY: "Dawn, noon, golden hour and night, for “A Day at Urban Nova”.",
  FLOOR_PLAN: "Images of the plan, if you have them as photos.",
  BRAND: "Site-wide images: the building, the street, the city.",
};

export const TIMES = ["DAWN", "NOON", "GOLDEN", "NIGHT"] as const;
export type TimeOfDay = (typeof TIMES)[number];
export const TIME_LABEL: Record<TimeOfDay, string> = { DAWN: "Dawn", NOON: "Noon", GOLDEN: "Golden hour", NIGHT: "Night" };

export const COMMON_ROOMS = ["Living", "Dining", "Kitchen", "Bedroom 1", "Bedroom 2", "Bedroom 3", "Bathroom", "Balcony", "Terrace", "Study", "Entrance", "Building"];

const TIME_WORDS: Record<TimeOfDay, string> = { DAWN: "in early morning light", NOON: "in midday light", GOLDEN: "at golden hour", NIGHT: "at night, lamps lit" };

/**
 * Alt text built from what we know. A starting point the admin accepts or edits,
 * never published silently (an empty alt stays empty until someone saves it).
 */
export function suggestAlt(p: { category: Category; roomLabel: string | null; timeOfDay: TimeOfDay | null; caption: string | null }, unitName: string | null) {
  const place = unitName ? `at ${unitName}` : "at Urban Nova Stays";
  const subject =
    p.category === "DETAIL"
      ? `Detail of the ${p.roomLabel?.toLowerCase() ?? "interior"}`
      : p.category === "HERO"
        ? (p.roomLabel ? `The ${p.roomLabel.toLowerCase()}` : "The residence")
        : p.category === "BRAND"
          ? (p.roomLabel ?? "Urban Nova Stays")
          : p.category === "FLOOR_PLAN"
            ? "Floor plan"
            : p.roomLabel ? `The ${p.roomLabel.toLowerCase()}` : "Interior";
  const time = p.timeOfDay ? ` ${TIME_WORDS[p.timeOfDay]}` : "";
  const extra = p.caption ? `: ${p.caption.replace(/\.$/, "")}` : "";
  return `${subject} ${p.category === "BRAND" ? "" : place}${time}${extra}`.replace(/\s+/g, " ").trim();
}

export type HealthInput = {
  status: string;
  category: Category;
  altText: string | null;
  timeOfDay: TimeOfDay | null;
  isCover: boolean;
};

export type HealthItem = { key: string; ok: boolean; label: string; detail?: string };

/** The checklist shown on each property's Photos tab. */
export function photoHealth(photos: HealthInput[]): HealthItem[] {
  const ready = photos.filter((p) => p.status === "READY");
  const times = new Set(ready.map((p) => p.timeOfDay).filter(Boolean));
  const missingTimes = TIMES.filter((t) => !times.has(t));
  const noAlt = ready.filter((p) => !p.altText?.trim()).length;
  const failed = photos.filter((p) => p.status === "FAILED").length;
  return [
    { key: "hero", ok: ready.some((p) => p.category === "HERO"), label: "A hero photo", detail: "Opens the property page." },
    { key: "cover", ok: ready.some((p) => p.isCover), label: "A cover photo", detail: "Shown on the homepage Collection and in shares." },
    { key: "count", ok: ready.length >= 8, label: "At least 8 photos", detail: `${ready.length} ready so far.` },
    { key: "alt", ok: ready.length > 0 && noAlt === 0, label: "Alt text on every photo", detail: noAlt ? `${noAlt} missing. Screen readers and Google rely on it.` : undefined },
    {
      key: "times",
      ok: missingTimes.length === 0,
      label: "Time-of-day shots",
      detail: missingTimes.length ? `Missing ${missingTimes.map((t) => TIME_LABEL[t]).join(", ")}. Needed for “A Day at Urban Nova”.` : undefined,
    },
    { key: "failed", ok: failed === 0, label: "No failed uploads", detail: failed ? `${failed} to retry or replace.` : undefined },
  ];
}
