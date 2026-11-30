import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { rateLimit } from "@/lib/rate-limit";
import { seed } from "../../prisma/seed";
import { TEST_URL } from "../support/db";

let prisma: PrismaClient;
beforeAll(() => {
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_URL, max: 25 }) });
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("seed", () => {
  it("creates 11 placeholder residences flagged 'Needs info', with no invented facts", async () => {
    await seed(prisma);
    const units = await prisma.unit.findMany({ where: { slug: { in: [...Array(10)].map((_, i) => `residence-${String(i + 1).padStart(2, "0")}`).concat("the-studio") } }, include: { ratePlan: true } });
    expect(units).toHaveLength(11);
    expect(units.filter((u) => u.type === "STUDIO")).toHaveLength(1);
    for (const u of units) {
      expect(u.status).toBe("DRAFT");
      expect(u.placeholderFields).toContain("rates");
      expect(u.ratePlan?.baseNightlyPaise).toBe(0);
    }
    const settings = await prisma.settings.findUniqueOrThrow({ where: { id: 1 } });
    expect(settings.gstin).toBeNull();
    expect(settings.placeholderFields).toEqual(expect.arrayContaining(["gstin", "city", "taxRates"]));
    expect(await prisma.review.count()).toBe(0); // never seeds testimonials
  });

  it("is idempotent and never overwrites edited content", async () => {
    await prisma.unit.update({ where: { slug: "residence-01" }, data: { name: "The Atelier", placeholderFields: [] } });
    await prisma.settings.update({ where: { id: 1 }, data: { gstin: "29ABCDE1234F1Z5" } });
    await seed(prisma);
    expect((await prisma.unit.findUniqueOrThrow({ where: { slug: "residence-01" } })).name).toBe("The Atelier");
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).gstin).toBe("29ABCDE1234F1Z5");
    expect(await prisma.unit.count({ where: { slug: { startsWith: "residence-" } } })).toBe(10);
  });
});

describe("rate limiter", () => {
  it("allows exactly `limit` of 20 simultaneous hits", async () => {
    const key = `test:${Date.now()}`;
    const results = await Promise.all(Array.from({ length: 20 }, () => rateLimit(key, 5, 60, prisma)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    expect(Math.max(...results.map((r) => r.count))).toBe(20);
  });

  it("starts a fresh window once the old one has passed", async () => {
    const key = `test-window:${Date.now()}`;
    await rateLimit(key, 1, 60, prisma);
    expect((await rateLimit(key, 1, 60, prisma)).allowed).toBe(false);
    await prisma.rateLimitBucket.update({ where: { key }, data: { resetAt: new Date(Date.now() - 1000) } });
    const fresh = await rateLimit(key, 1, 60, prisma);
    expect(fresh).toMatchObject({ allowed: true, count: 1 });
  });
});
