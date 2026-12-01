"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { quote } from "@/features/pricing/quote";
import { loadRates, loadTaxSlabs } from "@/features/pricing/server";
import type { Prisma } from "@/generated/prisma/client";
import { clientKey } from "@/lib/client-key";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { loadCheckout } from "./checkout";
import { couponProblem, normaliseCode } from "./coupons";
import { createHash, randomUUID } from "node:crypto";
import { getSessionUser } from "@/features/auth/guards";
import { encryptPII } from "@/lib/crypto";
import { storage } from "@/lib/storage";
import { DOC_KINDS, DOC_MAX_BYTES, DOC_MIME, ID_NOTICE_VERSION, detailsSchema, formCSchema, sniffMime, type DetailsInput, type FormCInput } from "./details";

type Result = { ok: true } | { ok: false; error: string };

/** Re-price a live hold on the server, with or without an offer code. */
async function reprice(code: string, couponCode: string | null): Promise<Result> {
  const b = await loadCheckout(code);
  if (!b) return { ok: false, error: "We couldn't find that booking." };
  if (!b.live) return { ok: false, error: "This hold has expired. Choose your dates again." };

  let coupon: Prisma.CouponGetPayload<object> | null = null;
  if (couponCode) {
    coupon = await db.coupon.findUnique({ where: { code: normaliseCode(couponCode) } });
    const [redemptions, guestRedemptions] = coupon
      ? await Promise.all([db.couponRedemption.count({ where: { couponId: coupon.id } }), db.couponRedemption.count({ where: { couponId: coupon.id, guestId: b.guest.id } })])
      : [0, 0];
    const problem = couponProblem(coupon, { now: new Date(), unitId: b.unit.id, redemptions, guestRedemptions });
    if (problem) return { ok: false, error: problem };
  }

  const [rates, taxes] = await Promise.all([loadRates(b.unit.id), loadTaxSlabs()]);
  if (!rates) return { ok: false, error: "These dates aren't priced right now. Please contact us." };
  const q = quote({
    from: b.checkIn,
    to: b.checkOut,
    guests: b.guests,
    rates,
    taxes,
    coupon: coupon ? { code: coupon.code, kind: coupon.kind, value: coupon.value, maxDiscountPaise: coupon.maxDiscountPaise, minNights: coupon.minNights, minSubtotalPaise: coupon.minSubtotalPaise } : null,
  });
  if (!q.ok) return { ok: false, error: q.message };

  const { count } = await db.booking.updateMany({
    where: { id: b.id, status: "HELD", holdExpiresAt: { gt: new Date() } },
    data: {
      lineItems: q.lines as unknown as Prisma.InputJsonValue,
      subtotalPaise: q.accommodationPaise + q.feesPaise,
      discountPaise: q.discountPaise,
      taxPaise: q.taxPaise,
      totalPaise: q.totalPaise,
      depositPaise: q.depositPaise,
      couponId: coupon?.id ?? null,
    },
  });
  return count ? { ok: true } : { ok: false, error: "This hold has expired. Choose your dates again." };
}

/** Apply an offer code to a held booking. Rate-limited, so codes can't be guessed. */
export async function applyCoupon(code: string, couponCode: string): Promise<Result> {
  const input = z.object({ code: z.string().max(20), coupon: z.string().trim().min(2).max(40) }).safeParse({ code, coupon: couponCode });
  if (!input.success) return { ok: false, error: "Enter the code as written." };
  const limit = await rateLimit(`coupon:${clientKey(await headers())}`, 10, 10 * 60);
  if (!limit.allowed) return { ok: false, error: "Too many attempts. Wait a few minutes and try again." };
  return reprice(input.data.code, input.data.coupon);
}

export async function removeCoupon(code: string): Promise<Result> {
  return reprice(z.string().max(20).parse(code), null);
}

// ── Your details ────────────────────────────────────────────────────────────


type FieldResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };
const fieldErrors = (e: z.ZodError) => Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message]));
/** Supabase stores phones without the "+". */
const samePhone = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a.replace(/\D/g, "") === b.replace(/\D/g, ""));
const isoDate = (s: string) => new Date(`${s}T00:00:00Z`);

/**
 * A live hold this visitor may edit, attached to their account. The first time
 * a signed-in guest saves, the hold (made anonymously) moves onto their guest
 * record: their existing one if they've booked before, else this one becomes theirs.
 */
async function claim(code: string) {
  const [b, user] = await Promise.all([loadCheckout(code), getSessionUser()]);
  if (!b) return { error: "We couldn't find that booking." } as const;
  if (!b.live) return { error: "This hold has expired. Choose your dates again." } as const;
  if (!user) return { error: "Sign in first." } as const;
  if (b.guest.signedIn) return { b, user, guestId: b.guest.id } as const;

  const guestId = await db.$transaction(async (tx) => {
    await tx.profile.upsert({ where: { id: user.id }, create: { id: user.id, role: "GUEST", email: user.email, phone: user.phone }, update: {} });
    const mine = await tx.guest.findUnique({ where: { profileId: user.id }, select: { id: true } });
    const current = await tx.guest.findUniqueOrThrow({ where: { id: b.guest.id }, select: { profileId: true } });
    if (current.profileId && current.profileId !== user.id) throw new Error("booking belongs to someone else");
    if (!mine) {
      await tx.guest.update({ where: { id: b.guest.id }, data: { profileId: user.id, email: b.guest.email ?? user.email, phone: b.guest.phone ?? (user.phone ? `+${user.phone}` : null) } });
      return b.guest.id;
    }
    // Move the hold (and anything already attached to it) onto their existing record.
    await tx.booking.update({ where: { id: b.id }, data: { guestId: mine.id } });
    await tx.guestDocument.updateMany({ where: { bookingId: b.id }, data: { guestId: mine.id } });
    await tx.consent.updateMany({ where: { bookingId: b.id }, data: { guestId: mine.id } });
    const left = await tx.booking.count({ where: { guestId: b.guest.id } });
    if (!left) await tx.guest.delete({ where: { id: b.guest.id } }).catch(() => undefined);
    return mine.id;
  });
  return { b, user, guestId } as const;
}

/** Contact details, address, arrival time, requests, and consent to keep the ID for the stay. */
export async function saveDetails(code: string, input: DetailsInput): Promise<FieldResult> {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "A few details need a look.", fieldErrors: fieldErrors(parsed.error) };
  const c = await claim(code);
  if ("error" in c) return { ok: false, error: c.error! };
  const d = parsed.data;
  const h = await headers();
  await db.$transaction(async (tx) => {
    const before = await tx.guest.findUniqueOrThrow({ where: { id: c.guestId }, select: { phone: true, phoneVerifiedAt: true } });
    const verified = samePhone(c.user.phone, d.phone) ? new Date() : samePhone(before.phone, d.phone) ? before.phoneVerifiedAt : null;
    await tx.guest.update({
      where: { id: c.guestId },
      data: {
        fullName: d.fullName, email: d.email, phone: d.phone, phoneVerifiedAt: verified,
        addressLine: d.addressLine, city: d.city, state: d.state, postalCode: d.postalCode, country: d.country, nationality: d.nationality,
      },
    });
    await tx.booking.update({
      where: { id: c.b.id },
      data: { arrivalTime: d.arrivalTime, specialRequests: d.specialRequests, formCStatus: d.nationality === "IN" ? "NOT_REQUIRED" : "PENDING" },
    });
    const consented = await tx.consent.count({ where: { bookingId: c.b.id, purpose: "ID_PROCESSING", withdrawnAt: null } });
    if (!consented)
      await tx.consent.create({
        data: { guestId: c.guestId, bookingId: c.b.id, purpose: "ID_PROCESSING", noticeVersion: ID_NOTICE_VERSION, ipHash: clientKey(h), userAgent: h.get("user-agent")?.slice(0, 300) ?? null },
      });
  });
  return { ok: true };
}

/** Form C (foreign nationals). Passport and visa numbers are stored encrypted. */
export async function saveFormC(code: string, input: FormCInput): Promise<FieldResult> {
  const parsed = formCSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "A few Form C details need a look.", fieldErrors: fieldErrors(parsed.error) };
  const c = await claim(code);
  if ("error" in c) return { ok: false, error: c.error! };
  const f = parsed.data;
  const g = await db.guest.findUniqueOrThrow({ where: { id: c.guestId }, select: { nationality: true } });
  const data = {
    surname: f.surname, givenName: f.givenName, gender: f.gender, dateOfBirth: isoDate(f.dateOfBirth), nationality: g.nationality,
    passportNumberEnc: encryptPII(f.passportNumber.toUpperCase()), passportPlaceIssue: f.passportPlaceIssue,
    passportIssueDate: isoDate(f.passportIssueDate), passportExpiry: isoDate(f.passportExpiry),
    visaNumberEnc: f.visaNumber ? encryptPII(f.visaNumber.toUpperCase()) : null, visaType: f.visaType, visaPlaceIssue: f.visaPlaceIssue,
    visaIssueDate: f.visaIssueDate ? isoDate(f.visaIssueDate) : null, visaExpiry: f.visaExpiry ? isoDate(f.visaExpiry) : null,
    arrivedFrom: f.arrivedFrom, arrivalInIndia: isoDate(f.arrivalInIndia), portOfArrival: f.portOfArrival, nextDestination: f.nextDestination,
    purposeOfVisit: f.purposeOfVisit, permanentAddress: f.permanentAddress, contactInIndia: f.contactInIndia,
  };
  await db.formCRecord.upsert({ where: { bookingId: c.b.id }, create: { bookingId: c.b.id, ...data }, update: data });
  await db.booking.update({ where: { id: c.b.id }, data: { formCStatus: "PENDING" } });
  return { ok: true };
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf" };

/** Step 1 of an ID upload: a one-time signed upload straight to the private bucket (the file never passes through our server). */
export async function startIdUpload(code: string, kind: string, contentType: string, size: number) {
  const k = z.enum(DOC_KINDS).safeParse(kind);
  if (!k.success) return { ok: false as const, error: "Choose which document this is." };
  if (!(DOC_MIME as readonly string[]).includes(contentType)) return { ok: false as const, error: "Upload a photo (JPG, PNG, HEIC, WebP) or a PDF." };
  if (!(size > 0 && size <= DOC_MAX_BYTES)) return { ok: false as const, error: "That file is over 10 MB. Take the photo again at a lower size, or upload a PDF scan." };
  const c = await claim(code);
  if ("error" in c) return { ok: false as const, error: c.error! };
  if ((await db.guestDocument.count({ where: { bookingId: c.b.id, purgedAt: null } })) >= 6) return { ok: false as const, error: "That's enough documents for one booking. Remove one first." };
  const limit = await rateLimit(`id-upload:${c.b.id}`, 20, 60 * 60);
  if (!limit.allowed) return { ok: false as const, error: "Too many uploads. Wait a while and try again." };
  const key = `${c.b.id}/${k.data.toLowerCase()}-${randomUUID()}.${EXT[contentType]}`;
  return { ok: true as const, key, target: await storage().signedUpload("guest-docs", key, contentType) };
}

/** Step 2: check what actually arrived (real type from its bytes, size), then record it with its deletion date. */
export async function finishIdUpload(code: string, key: string, kind: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const k = z.enum(DOC_KINDS).safeParse(kind);
  const c = await claim(code);
  if ("error" in c) return { ok: false, error: c.error! };
  if (!k.success || !key.startsWith(`${c.b.id}/`) || key.includes("..")) return { ok: false, error: "That upload doesn't belong to this booking." };
  const stat = await storage().stat("guest-docs", key);
  if (!stat) return { ok: false, error: "The upload didn't arrive. Try again." };
  const body = await storage().get("guest-docs", key);
  const mime = sniffMime(body.subarray(0, 16));
  if (!mime || body.length > DOC_MAX_BYTES) {
    await storage().remove("guest-docs", [key]);
    return { ok: false, error: "That file isn't a photo or PDF we can read." };
  }
  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { idRetentionDays: true } });
  const days = settings?.idRetentionDays ?? 30;
  const checkOut = isoDate(c.b.checkOut);
  await db.guestDocument.create({
    data: {
      guestId: c.guestId, bookingId: c.b.id, kind: k.data, storageKey: key, mimeType: mime, sizeBytes: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
      deleteAfter: new Date(checkOut.getTime() + days * 86_400_000),
    },
  });
  return { ok: true };
}

export async function removeIdDocument(code: string, documentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = await claim(code);
  if ("error" in c) return { ok: false, error: c.error! };
  const doc = await db.guestDocument.findFirst({ where: { id: documentId, bookingId: c.b.id, purgedAt: null } });
  if (!doc) return { ok: false, error: "That document is already gone." };
  await storage().remove("guest-docs", [doc.storageKey]);
  await db.guestDocument.delete({ where: { id: doc.id } });
  return { ok: true };
}

/** After a WhatsApp code verified the phone on their sign-in, mark the guest's phone verified (if it's the same number). */
export async function confirmPhone(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = await claim(code);
  if ("error" in c) return { ok: false, error: c.error! };
  const g = await db.guest.findUniqueOrThrow({ where: { id: c.guestId }, select: { phone: true } });
  if (!samePhone(c.user.phone, g.phone)) return { ok: false, error: "That number isn't verified yet. Request a code and enter it." };
  await db.guest.update({ where: { id: c.guestId }, data: { phoneVerifiedAt: new Date() } });
  return { ok: true };
}
