/**
 * Phase 3 pure logic: device tiers, homepage content rules, stay dates.
 */
import { glance } from "@/features/homepage/glance";
import { describe, expect, it } from "vitest";
import { decideTier, type TierSignals } from "@/experience/core/tier";
import { doorRect } from "@/experience/core/door";
import {
  DEFAULT_CONTENT,
  chapterSchemas,
  isPlaceholder,
  publicLines,
  publicText,
  readContent,
  slotCapacity,
} from "@/features/homepage/schema";
import { addDays, addMonths, daysInMonth, nightsBetween, parseStay, todayIST } from "@/lib/dates";

const desktop: TierSignals = {
  reducedMotion: false, saveData: false, finePointer: true, width: 1440, cores: 8, memoryGb: 8, webgl2: true, renderer: "ANGLE (Apple, Apple M2, OpenGL 4.1)",
};

describe("device tiers", () => {
  it("gives a capable desktop the full experience", () => {
    expect(decideTier(desktop)).toBe("full");
  });
  it("reduced motion or Save-Data always means static, whatever the hardware", () => {
    expect(decideTier({ ...desktop, reducedMotion: true })).toBe("static");
    expect(decideTier({ ...desktop, saveData: true })).toBe("static");
  });
  it("phones, narrow windows and touch get lite", () => {
    expect(decideTier({ ...desktop, finePointer: false })).toBe("lite");
    expect(decideTier({ ...desktop, width: 900 })).toBe("lite");
  });
  it("software or missing WebGL2 gets lite", () => {
    expect(decideTier({ ...desktop, renderer: "Google SwiftShader" })).toBe("lite");
    expect(decideTier({ ...desktop, renderer: "llvmpipe (LLVM 15.0.7, 256 bits)" })).toBe("lite");
    expect(decideTier({ ...desktop, webgl2: false })).toBe("lite");
  });
  it("weak CPUs get lite; unknown memory isn't held against the device", () => {
    expect(decideTier({ ...desktop, cores: 2 })).toBe("lite");
    expect(decideTier({ ...desktop, memoryGb: 2 })).toBe("lite");
    expect(decideTier({ ...desktop, memoryGb: null })).toBe("full");
  });
});

describe("doorway geometry", () => {
  it("is a centred opening narrower than the viewport, with its top below the header", () => {
    const d = doorRect(1440, 900, 16);
    expect(d.x).toBeGreaterThan(0);
    expect(d.x).toBeLessThan(720);
    expect(d.y).toBeGreaterThan(0);
    expect(d.r).toBeGreaterThan(0);
  });
});

describe("homepage content", () => {
  it("recognises placeholder copy", () => {
    expect(isPlaceholder("[Noon line]")).toBe(true);
    expect(isPlaceholder("  [Manifesto line one] ")).toBe(true);
    expect(isPlaceholder("")).toBe(true);
    expect(isPlaceholder("Coffee on the balcony before the city wakes.")).toBe(false);
    expect(isPlaceholder("A [bracketed] word inside a sentence")).toBe(false);
  });

  it("hides placeholders on the public page and shows them in preview", () => {
    expect(publicText("[Night line]", false)).toBeNull();
    expect(publicText("[Night line]", true)).toBe("[Night line]");
    expect(publicText("Lights low.", false)).toBe("Lights low.");
    expect(publicText("   ", true)).toBeNull();
    expect(publicLines(["[one]", "Real line", ""], false)).toEqual(["Real line"]);
    expect(publicLines(["[one]", "Real line", ""], true)).toEqual(["[one]", "Real line"]);
  });

  it("reads valid content as stored", () => {
    const c = readContent("RESERVE", { line: "Choose your dates." });
    expect(c).toEqual({ line: "Choose your dates." });
  });

  it("falls back field by field instead of failing the page", () => {
    // Title too long → invalid overall; the valid intro survives, title falls back.
    const c = readContent("COLLECTION", { title: "x".repeat(500), intro: "Kept intro" });
    expect(c.title).toBe(DEFAULT_CONTENT.COLLECTION.title);
    expect(c.intro).toBe("Kept intro");
    expect(readContent("DAY", null)).toEqual(DEFAULT_CONTENT.DAY);
  });

  it("never seeds marketing copy in defaults", () => {
    expect(DEFAULT_CONTENT.MANIFESTO.lines).toEqual([]);
    expect(DEFAULT_CONTENT.DAY.moments.every((m) => m.line === "")).toBe(true);
    expect(DEFAULT_CONTENT.RESERVE.line).toBe("");
  });

  it("enforces the shapes the chapters rely on", () => {
    expect(chapterSchemas.DAY.safeParse({ title: "t", moments: DEFAULT_CONTENT.DAY.moments.slice(0, 3) }).success).toBe(false);
    expect(chapterSchemas.DAY.safeParse({ title: "t", moments: [{ ...DEFAULT_CONTENT.DAY.moments[0], time: "25:00" }, ...DEFAULT_CONTENT.DAY.moments.slice(1)] }).success).toBe(false);
    expect(chapterSchemas.MANIFESTO.safeParse({ lines: ["a", "b", "c", "d", "e"] }).success).toBe(false);
    expect(chapterSchemas.ARRIVAL.safeParse({ headline: [] }).success).toBe(false);
  });

  it("knows how many photos each slot holds", () => {
    expect(slotCapacity("ARRIVAL", "hero")).toBe(1);
    expect(slotCapacity("DAY", "NIGHT")).toBe(1);
    expect(slotCapacity("PRELOADER", "fragment")).toBe(8);
    expect(slotCapacity("DETAILS", "detail")).toBe(6);
    expect(slotCapacity("ARRIVAL", "nope")).toBe(0);
    expect(slotCapacity("COLLECTION", "hero")).toBe(0);
  });
});

describe("stay dates (IST)", () => {
  it("takes today's date in India, not UTC", () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in India.
    expect(todayIST(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
    expect(todayIST(new Date("2026-12-31T18:00:00Z"))).toBe("2026-12-31");
  });

  it("does calendar arithmetic without time-zone drift", () => {
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
    expect(nightsBetween("2027-03-28", "2027-04-02")).toBe(5);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-01");
    expect(daysInMonth("2028-02-10")).toBe(29);
  });

  it("validates a stay from query params", () => {
    const today = "2027-01-10";
    expect(parseStay("2027-01-12", "2027-01-15", today)).toEqual({ from: "2027-01-12", to: "2027-01-15", nights: 3 });
    expect(parseStay("2027-01-09", "2027-01-12", today)).toBeNull(); // in the past
    expect(parseStay("2027-01-12", "2027-01-12", today)).toBeNull(); // zero nights
    expect(parseStay("2027-01-15", "2027-01-12", today)).toBeNull(); // backwards
    expect(parseStay("12/01/2027", "2027-01-15", today)).toBeNull();
    expect(parseStay(undefined, "2027-01-15", today)).toBeNull();
  });
});

describe("At a glance", () => {
  const u = (name: string, maxGuests: number, fromNightlyPaise: number, checkInTime: string | null = null) => ({ name, maxGuests, fromNightlyPaise, checkInTime });

  it("counts from the residences: how many, most guests, lowest real rate", () => {
    const g = glance([u("Sage", 4, 1900000), u("Studio", 2, 1150000), u("Unpriced", 6, 0)], "14:00");
    expect(g).toEqual({ residences: 3, maxGuests: 6, fromNightlyPaise: 1150000, checkIn: "14:00", names: ["Sage", "Studio", "Unpriced"] });
  });

  it("leaves check-in out when residences differ, and the rate out when none is set", () => {
    const g = glance([u("A", 2, 0, "15:00"), u("B", 2, 0)], "14:00");
    expect(g.checkIn).toBeNull();
    expect(g.fromNightlyPaise).toBeNull();
    expect(glance([u("A", 2, 0, "14:00"), u("B", 2, 0)], "14:00").checkIn).toBe("14:00");
  });

  it("has a title by default and in the schema", () => {
    expect(DEFAULT_CONTENT.AT_A_GLANCE.title).toBe("At a glance");
    expect(readContent("AT_A_GLANCE", null).title).toBe("At a glance");
    expect(chapterSchemas.AT_A_GLANCE.safeParse({ title: "x".repeat(500) }).success).toBe(false);
  });
});
