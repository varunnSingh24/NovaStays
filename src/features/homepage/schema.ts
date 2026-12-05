/**
 * Homepage chapter content, as edited in Admin → Homepage. Pure; safe on the client.
 *
 * Rule: never invent copy. Seeded placeholders look like "[Noon line]". They
 * are shown (marked) in preview, and removed from the public page. A chapter
 * left with nothing to say is not shown publicly.
 */
import { z } from "zod";

export const CHAPTERS = [
  "PRELOADER", "ARRIVAL", "MANIFESTO", "AT_A_GLANCE", "COLLECTION", "DAY", "DETAILS", "FLOOR_PLAN", "NEIGHBOURHOOD", "GUEST_WORDS", "RESERVE", "FOOTER",
] as const;
export type ChapterKey = (typeof CHAPTERS)[number];

export const CHAPTER_META: Record<ChapterKey, { number: string; title: string; about: string }> = {
  PRELOADER: { number: "00", title: "Preloader", about: "Wordmark and photo fragments on a first visit." },
  ARRIVAL: { number: "01", title: "The Arrival", about: "The opening: a doorway into one photograph." },
  MANIFESTO: { number: "02", title: "Manifesto", about: "Three lines that say who you are." },
  AT_A_GLANCE: { number: "03", title: "At a glance", about: "How many residences, how many guests, the lowest nightly rate and check-in time, counted from your residences and Settings." },
  COLLECTION: { number: "04", title: "The Collection", about: "Every published residence, in your order." },
  DAY: { number: "05", title: "A Day at Urban Nova", about: "Dawn to night in four photographs." },
  DETAILS: { number: "06", title: "The Details", about: "Close-ups and the numbers behind them. Shown once it has an intro or a number, so the photos never stand without words." },
  FLOOR_PLAN: { number: "07", title: "Floor plan to space", about: "One residence's plan, drawn then built." },
  NEIGHBOURHOOD: { number: "08", title: "The Neighbourhood", about: "What's near, and how far." },
  GUEST_WORDS: { number: "09", title: "Guest Words", about: "Real reviews only. Hidden until you add some." },
  RESERVE: { number: "10", title: "Reserve", about: "The invitation to check dates." },
  FOOTER: { number: "—", title: "Footer", about: "Wordmark, contact and policies." },
};

export const TIMES = ["DAWN", "NOON", "GOLDEN", "NIGHT"] as const;

const line = z.string().trim().max(120);
const para = z.string().trim().max(500);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const chapterSchemas = {
  PRELOADER: z.object({}),
  ARRIVAL: z.object({ headline: z.array(line).min(1).max(3), kicker: line.optional() }),
  MANIFESTO: z.object({ lines: z.array(z.string().trim().max(160)).max(4) }),
  AT_A_GLANCE: z.object({ title: line }),
  COLLECTION: z.object({ title: line, intro: para.optional() }),
  DAY: z.object({
    title: line,
    moments: z.array(z.object({ slot: z.enum(TIMES), time: hhmm, line })).length(4),
  }),
  DETAILS: z.object({
    title: line,
    intro: para.optional(),
    facts: z.array(z.object({ label: z.string().trim().max(40), value: z.number(), unit: z.string().trim().max(12).optional(), prefix: z.string().trim().max(12).optional() })).max(6).optional(),
  }),
  FLOOR_PLAN: z.object({ title: line, intro: para.optional() }),
  NEIGHBOURHOOD: z.object({ title: line, intro: para.optional() }),
  GUEST_WORDS: z.object({ title: line }),
  RESERVE: z.object({ line: z.string().trim().max(140) }),
  FOOTER: z.object({ note: para.optional() }),
} satisfies Record<ChapterKey, z.ZodType>;

export type ChapterContent<K extends ChapterKey> = z.infer<(typeof chapterSchemas)[K]>;

/** Defaults used when stored content is missing or invalid: structural, never marketing copy. */
export const DEFAULT_CONTENT: { [K in ChapterKey]: ChapterContent<K> } = {
  PRELOADER: {},
  ARRIVAL: { headline: ["Urban Nova"] },
  MANIFESTO: { lines: [] },
  AT_A_GLANCE: { title: "At a glance" },
  COLLECTION: { title: "The Collection" },
  DAY: {
    title: "A Day at Urban Nova",
    moments: [
      { slot: "DAWN", time: "06:10", line: "" },
      { slot: "NOON", time: "12:40", line: "" },
      { slot: "GOLDEN", time: "17:50", line: "" },
      { slot: "NIGHT", time: "22:30", line: "" },
    ],
  },
  DETAILS: { title: "The Details" },
  FLOOR_PLAN: { title: "Floor plan to space" },
  NEIGHBOURHOOD: { title: "The Neighbourhood" },
  GUEST_WORDS: { title: "Guest Words" },
  RESERVE: { line: "" },
  FOOTER: {},
};

/** Parse stored JSON, falling back to defaults field by field rather than failing the page. */
export function readContent<K extends ChapterKey>(key: K, raw: unknown): ChapterContent<K> {
  const parsed = chapterSchemas[key].safeParse(raw);
  if (parsed.success) return parsed.data as ChapterContent<K>;
  // Keep every field that is valid on its own; only the broken ones fall back.
  const shape = (chapterSchemas[key] as unknown as z.ZodObject<z.ZodRawShape>).shape;
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const kept: Record<string, unknown> = {};
  for (const [field, schema] of Object.entries(shape)) {
    if (!(field in obj)) continue;
    const r = (schema as z.ZodType).safeParse(obj[field]);
    if (r.success && r.data !== undefined) kept[field] = r.data;
  }
  return { ...DEFAULT_CONTENT[key], ...kept } as ChapterContent<K>;
}

export const isPlaceholder = (s: string | null | undefined) => !s || /^\s*\[.*\]\s*$/.test(s);

/** Remove placeholder text for the public page (keeps it, marked, in preview). */
export function publicText(s: string | null | undefined, preview: boolean): string | null {
  if (!s?.trim()) return null;
  if (isPlaceholder(s)) return preview ? s : null;
  return s;
}

export function publicLines(lines: string[] | undefined, preview: boolean): string[] {
  return (lines ?? []).map((l) => publicText(l, preview)).filter((l): l is string => Boolean(l));
}

/** Photo slots each chapter offers in the editor. "many" slots hold an ordered list. */
export const CHAPTER_SLOTS: Partial<Record<ChapterKey, { slot: string; label: string; many?: boolean; max?: number }[]>> = {
  PRELOADER: [{ slot: "fragment", label: "Fragments (up to 8)", many: true, max: 8 }],
  ARRIVAL: [{ slot: "hero", label: "Hero photograph" }],
  MANIFESTO: [{ slot: "background", label: "Blurred background" }],
  DAY: TIMES.map((t) => ({ slot: t, label: { DAWN: "Dawn", NOON: "Noon", GOLDEN: "Golden hour", NIGHT: "Night" }[t] })),
  DETAILS: [{ slot: "detail", label: "Detail photographs (up to 6)", many: true, max: 6 }],
  RESERVE: [{ slot: "background", label: "Background" }],
};

/** How many photos a slot holds: 1 unless it's a "many" slot. */
export function slotCapacity(key: ChapterKey, slot: string): number {
  const def = CHAPTER_SLOTS[key]?.find((d) => d.slot === slot);
  if (!def) return 0;
  return def.many ? (def.max ?? 8) : 1;
}
