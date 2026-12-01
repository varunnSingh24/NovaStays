/**
 * Phase 8 pure logic: the legal-page Markdown subset (safe by construction),
 * {{token}} filling without invented facts, indexing rules, and structured
 * data that leaves out anything still "Needs info".
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/lib/db", () => ({ db: {} }));
const { Markdown, fillTokens } = await import("@/features/legal/markdown");
const { indexable } = await import("@/features/seo/indexing");
const { businessJsonLd, residenceJsonLd } = await import("@/features/seo/jsonld");
const { hoursLabel } = await import("@/features/legal/data");

const html = (src: string, blocks = {}) => renderToStaticMarkup(<Markdown source={src} blocks={blocks} />);

describe("legal Markdown", () => {
  it("renders headings, lists, bold and links", () => {
    const out = html("## Payment\n- One **two**\n- See [terms](/terms) or [mail](mailto:a@b.test)\n\n1. First\n2. Second\n\nPlain text\nwraps on.");
    expect(out).toContain("<h2");
    expect(out).toMatch(/<ul[^>]*><li>One <strong[^>]*>two<\/strong><\/li>/);
    expect(out).toContain('href="/terms"');
    expect(out).toContain('href="mailto:a@b.test"');
    expect(out).toMatch(/<ol[^>]*><li>First<\/li><li>Second<\/li><\/ol>/);
    expect(out).toContain("Plain text wraps on.");
  });
  it("can't be used to inject markup or scripts", () => {
    const out = html('<script>alert(1)</script>\n[x](javascript:alert(1)) [y](//evil.test) <img src=x onerror=alert(1)>');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain('href="//evil.test"');
    expect(out).toContain("&lt;script&gt;");
  });
  it("block tokens on their own line become components", () => {
    expect(html("Intro\n{{policies}}\nAfter", { policies: <table data-p="1" /> })).toMatch(/<p[^>]*>Intro<\/p><div><table data-p="1"><\/table><\/div><p[^>]*>After<\/p>/);
  });
  it("unknown facts read '(to be confirmed)', never a placeholder", () => {
    expect(fillTokens("By {{legalName}}, GSTIN {{gstin}}. {{policies}}", { legalName: "Nova Hospitality LLP", gstin: null }, ["policies"])).toBe("By Nova Hospitality LLP, GSTIN (to be confirmed). {{policies}}");
  });
  it("policy ladder in words", () => {
    expect(hoursLabel(168)).toBe("7 days or more before check-in");
    expect(hoursLabel(48)).toBe("48 hours or more before check-in");
  });
});

describe("indexing", () => {
  it("only the production deployment is indexed", () => {
    const env = { ...process.env };
    try {
      delete process.env.VERCEL_ENV;
      delete process.env.SITE_NOINDEX;
      expect(indexable()).toBe(true);
      process.env.VERCEL_ENV = "preview";
      expect(indexable()).toBe(false);
      process.env.VERCEL_ENV = "production";
      expect(indexable()).toBe(true);
      process.env.SITE_NOINDEX = "1";
      expect(indexable()).toBe(false);
    } finally {
      process.env = env;
    }
  });
});

describe("structured data", () => {
  const facts = { name: "Urban Nova Stays", legalName: undefined, telephone: "+919800000000", email: undefined, city: "Bengaluru", region: undefined, sameAs: [] };
  it("business: only known facts, locality not street", () => {
    const j = businessJsonLd(facts);
    expect(j).toMatchObject({ "@type": "LodgingBusiness", name: "Urban Nova Stays", telephone: "+919800000000", address: { addressLocality: "Bengaluru", addressCountry: "IN" } });
    expect(j).not.toHaveProperty("email");
    expect(JSON.stringify(j)).not.toContain("streetAddress");
  });
  it("residence: drops fields still flagged Needs info, and never includes ratings", () => {
    const u = { slug: "atelier", name: "The Atelier", tagline: "Calm", maxGuests: 3, bedrooms: 1, bathrooms: 1, areaSqft: 1180, amenityList: [{ name: "Wi-Fi", group: "", note: null }], photos: [], placeholderFields: ["areaSqft", "tagline"], checkInFrom: "14:00", checkOutBy: "11:00" } as never;
    const [rental] = residenceJsonLd(u, facts) as unknown as [Record<string, unknown>];
    expect(rental).toMatchObject({ "@type": "VacationRental", name: "The Atelier", containsPlace: { occupancy: { maxValue: 3 }, numberOfBedrooms: 1 } });
    expect(rental).not.toHaveProperty("description");
    expect(JSON.stringify(rental)).not.toContain("floorSize");
    expect(JSON.stringify(rental)).not.toMatch(/aggregateRating|review/i);
  });
});

describe("test-site switch", () => {
  it("console providers: allowed in development and on a test site, refused on the real site", async () => {
    const { consoleProvidersAllowed, isTestSite } = await import("@/lib/site-mode");
    const env = { ...process.env };
    const set = (k: string, v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else (process.env as Record<string, string>)[k] = v;
    };
    try {
      set("NODE_ENV", "production");
      set("TEST_SITE", undefined);
      expect(consoleProvidersAllowed()).toBe(false);
      expect(isTestSite()).toBe(false);
      set("TEST_SITE", "1");
      expect(consoleProvidersAllowed()).toBe(true);
      expect(indexable()).toBe(false); // a test site is never indexed
      set("NODE_ENV", "development");
      set("TEST_SITE", undefined);
      expect(consoleProvidersAllowed()).toBe(true);
    } finally {
      process.env = env;
    }
  });
});
