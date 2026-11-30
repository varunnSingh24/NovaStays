import { describe, expect, it } from "vitest";
import { planFile } from "@/features/photos/import-plan";

const r = "/import";
describe("bulk import folder layout", () => {
  it("maps folders to property, category, room and time of day", () => {
    expect(planFile(r, "/import/the-atelier/hero/IMG_1.HEIC")).toMatchObject({ slug: "the-atelier", category: "HERO", roomLabel: null });
    expect(planFile(r, "/import/the-atelier/Rooms/Bedroom 1/a.jpg")).toMatchObject({ category: "ROOM", roomLabel: "Bedroom 1" });
    expect(planFile(r, "/import/the-atelier/details/marble.webp")).toMatchObject({ category: "DETAIL", roomLabel: null });
    expect(planFile(r, "/import/the-atelier/time-of-day/Golden/x.png")).toMatchObject({ category: "TIME_OF_DAY", timeOfDay: "GOLDEN" });
    expect(planFile(r, "/import/the-atelier/time-of-day/sunset/x.png")).toMatchObject({ timeOfDay: "GOLDEN" });
    expect(planFile(r, "/import/brand/street.jpg")).toMatchObject({ slug: null, category: "BRAND" });
    expect(planFile(r, "/import/brand/The building/dusk.jpg")).toMatchObject({ category: "BRAND", roomLabel: "The building" });
  });

  it("explains anything it skips", () => {
    expect(planFile(r, "/import/the-atelier/hero/notes.txt")).toEqual({ file: "/import/the-atelier/hero/notes.txt", skip: "not a photo" });
    expect(planFile(r, "/import/the-atelier/misc/a.jpg")).toMatchObject({ skip: expect.stringContaining("hero, rooms, details") });
    expect(planFile(r, "/import/the-atelier/time-of-day/teatime/a.jpg")).toMatchObject({ skip: expect.stringContaining("dawn, noon, golden or night") });
    expect(planFile(r, "/import/the-atelier/a.jpg")).toHaveProperty("skip");
  });
});
