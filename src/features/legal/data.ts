import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { clock } from "@/features/notifications/templates";
import type { RefundRule } from "@/features/units/public";
import { db } from "@/lib/db";

export const LEGAL_SLUGS = ["terms", "privacy", "cancellation-refund", "house-rules", "contact"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

/** Business facts for {{tokens}}: only those filled in (never a "Needs info" placeholder). */
async function facts() {
  const s = await db.settings.findUnique({ where: { id: 1 } });
  const ph = new Set(s?.placeholderFields ?? []);
  const known = (group: string, v: string | null | undefined) => (v && !ph.has(group) ? v : null);
  const address = [known("address", s?.addressLine), known("city", s?.city), [known("address", s?.state), known("address", s?.postalCode)].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return {
    businessName: s?.businessName ?? "Urban Nova Stays",
    legalName: known("legalName", s?.legalName) ?? s?.businessName ?? null,
    address,
    city: known("city", s?.city),
    email: known("email", s?.email),
    phone: known("phone", s?.phone),
    whatsapp: known("whatsapp", s?.whatsapp),
    gstin: known("gstin", s?.gstin),
    checkInTime: !ph.has("checkInOut") && s ? clock(s.defaultCheckInTime) : null,
    checkOutTime: !ph.has("checkInOut") && s ? clock(s.defaultCheckOutTime) : null,
    idRetentionDays: !ph.has("idRetention") && s ? String(s.idRetentionDays) : null,
    holdMinutes: "15",
    siteUrl: site.replace(/^https?:\/\//, ""),
  };
}

/** Every cancellation policy a published residence uses (or the business default), with its rules in words. */
async function policiesInUse() {
  const [units, s] = await Promise.all([
    db.unit.findMany({ where: { status: "PUBLISHED", deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { name: true, cancellationPolicyId: true } }),
    db.settings.findUnique({ where: { id: 1 }, select: { defaultCancellationId: true, placeholderFields: true } }),
  ]);
  const fallback = s?.defaultCancellationId && !s.placeholderFields.includes("defaultCancellation") ? s.defaultCancellationId : null;
  const byPolicy = new Map<string, string[]>();
  for (const u of units) {
    const id = u.cancellationPolicyId ?? fallback;
    if (id) byPolicy.set(id, [...(byPolicy.get(id) ?? []), u.name]);
  }
  const policies = await db.cancellationPolicy.findMany({ where: { id: { in: [...byPolicy.keys()] } } });
  return policies.map((p) => ({
    name: p.name,
    summary: p.summary,
    refundsFees: p.refundsFees,
    residences: byPolicy.get(p.id) ?? [],
    rules: ((p.rules as RefundRule[]) ?? []).slice().sort((a, b) => b.minHoursBeforeCheckIn - a.minHoursBeforeCheckIn),
  }));
}

/** Each published residence's own house rules, where they've been written (not "Needs info"). */
async function residenceRules() {
  const units = await db.unit.findMany({ where: { status: "PUBLISHED", deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { name: true, slug: true, houseRules: true, placeholderFields: true } });
  return units
    .filter((u) => !u.placeholderFields.includes("houseRules"))
    .map((u) => ({ name: u.name, slug: u.slug, rules: ((u.houseRules as { title: string; body: string }[] | null) ?? []).filter((r) => r.title?.trim()) }))
    .filter((u) => u.rules.length);
}

export async function legalPage(slug: LegalSlug) {
  "use cache";
  cacheLife("max");
  cacheTag("legal", "settings", "units");
  const page = await db.legalPage.findUnique({ where: { slug } });
  if (!page) return null;
  const [f, policies, rules] = await Promise.all([facts(), slug === "cancellation-refund" ? policiesInUse() : [], slug === "house-rules" ? residenceRules() : []]);
  return { ...page, facts: f, policies, residenceRules: rules };
}
export type LegalPageData = NonNullable<Awaited<ReturnType<typeof legalPage>>>;

/** "168" → "7 days", "48" → "48 hours". */
export function hoursLabel(h: number) {
  if (h === 0) return "any time before check-in";
  return h % 24 === 0 && h >= 72 ? `${h / 24} days or more before check-in` : `${h} hours or more before check-in`;
}
