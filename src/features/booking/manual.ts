import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { issueInvoice } from "@/features/invoices/issue";
import { enqueue } from "@/features/jobs/queue";
import { afterConfirm } from "@/features/payments/settle";
import { loadRates, loadTaxSlabs } from "@/features/pricing/server";
import { quote, type RatesInput } from "@/features/pricing/quote";
import { bookingPolicy } from "@/features/units/public";
import { addDays, isISODate } from "@/lib/dates";
import { db } from "@/lib/db";
import { bookingCode } from "./codes";
import { isOverlap } from "./hold";
import { phoneFromInput } from "@/features/messaging/provider";
/** Accepts local Indian formats (98765 43210) as well as full international numbers. */
const phoneInput = (v: string) => {
  if (!v.trim()) return "";
  try {
    return phoneFromInput(v);
  } catch {
    return v.trim();
  }
};


/**
 * Phone, walk-in and other bookings taken by an admin. They go straight to
 * CONFIRMED (the dates are agreed), through the same database guarantees as
 * online bookings: the no-overlap constraint and the owner-block guard refuse
 * a clash. Price comes from the residence's rates (with an optional agreed
 * nightly rate), so GST is worked out exactly as online.
 */
export const manualSchema = z
  .object({
    unitId: z.string().min(1),
    from: z.string().refine(isISODate, "Choose a check-in date"),
    to: z.string().refine(isISODate, "Choose a check-out date"),
    adults: z.coerce.number().int().min(1).max(30),
    children: z.coerce.number().int().min(0).max(30).default(0),
    source: z.enum(["PHONE", "WALK_IN", "OTHER_MANUAL"]),
    fullName: z.string().trim().min(2, "The guest's name"),
    email: z.email().trim().toLowerCase().optional().or(z.literal("").transform(() => undefined)),
    phone: z.string().optional().transform((v) => (v?.trim() ? phoneInput(v) : undefined)).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "International format, e.g. +919876543210").optional()),
    nationality: z.string().length(2).default("IN"),
    agreedNightlyPaise: z.coerce.number().int().min(0).optional().nullable(),
    ignoreMinNights: z.boolean().default(false),
    paid: z.enum(["PAID", "UNPAID"]),
    method: z.string().trim().max(40).optional(),
    reference: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
    notifyGuest: z.boolean().default(true),
  })
  .refine((v) => v.to > v.from, { path: ["to"], message: "Check-out must be after check-in" });
export type ManualInput = z.input<typeof manualSchema>;

export type ManualResult = { ok: true; code: string; bookingId: string; totalPaise: number } | { ok: false; error: string; field?: string };

/** The price a manual booking would get. Pure apart from loading rates. */
export async function manualQuote(unitId: string, i: Pick<z.output<typeof manualSchema>, "from" | "to" | "adults" | "children" | "agreedNightlyPaise" | "ignoreMinNights">) {
  const [rates, taxes] = await Promise.all([loadRates(unitId), loadTaxSlabs()]);
  if (!rates) return { ok: false as const, error: "This residence has no rates yet. Set them under Properties → Pricing." };
  let r: RatesInput = rates;
  if (i.agreedNightlyPaise != null) r = { ...r, baseNightlyPaise: i.agreedNightlyPaise, weekendNightlyPaise: null, seasons: [] };
  if (i.ignoreMinNights) r = { ...r, minNights: 1, maxNights: null, seasons: r.seasons.map((s) => ({ ...s, minNights: null })) };
  const guests = i.adults + i.children;
  // An admin may seat more than the online maximum (a cot, a friend on the sofa): price it, don't refuse it.
  if (guests > r.maxGuests) r = { ...r, maxGuests: guests };
  const q = quote({ from: i.from, to: i.to, guests, rates: r, taxes });
  if (!q.ok) return { ok: false as const, error: q.message };
  return { ok: true as const, quote: q };
}

export async function createManualBooking(input: ManualInput, admin: { id: string; role: "OWNER" | "MANAGER" }): Promise<ManualResult> {
  const parsed = manualSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") };
  }
  const v = parsed.data;
  if (v.to > addDays(v.from, 90)) return { ok: false, error: "Stays longer than 90 nights need to be split.", field: "to" };
  if (!v.email && !v.phone) return { ok: false, error: "Add an email or a phone number, so the guest can be reached.", field: "email" };
  const priced = await manualQuote(v.unitId, v);
  if (!priced.ok) return { ok: false, error: priced.error };
  const q = priced.quote;
  const policy = await bookingPolicy(v.unitId);

  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT release_stale_holds(${v.unitId}, ${v.from}::date, ${v.to}::date)`;
      // An existing account with this email gets the booking in "Your stays".
      const profile = v.email ? await tx.profile.findUnique({ where: { email: v.email }, select: { id: true, guest: { select: { id: true } } } }) : null;
      const now = new Date();
      // The guest gave this number to you and agreed to messages on it: that stands in for the WhatsApp code online guests enter.
      const phoneVerifiedAt = v.phone && v.notifyGuest ? now : undefined;
      const guest = profile?.guest
        ? await tx.guest.update({ where: { id: profile.guest.id }, data: { fullName: v.fullName, ...(v.phone ? { phone: v.phone, phoneVerifiedAt } : {}) } })
        : await tx.guest.create({ data: { fullName: v.fullName, email: v.email ?? null, phone: v.phone ?? null, phoneVerifiedAt: phoneVerifiedAt ?? null, nationality: v.nationality, country: v.nationality, profileId: profile?.id ?? null } });
      const code = bookingCode();
      const booking = await tx.booking.create({
        data: {
          code,
          unitId: v.unitId,
          guestId: guest.id,
          status: "CONFIRMED",
          source: v.source,
          checkIn: new Date(`${v.from}T00:00:00Z`),
          checkOut: new Date(`${v.to}T00:00:00Z`),
          adults: v.adults,
          children: v.children,
          lineItems: q.lines as unknown as Prisma.InputJsonValue,
          subtotalPaise: q.subtotalPaise,
          discountPaise: q.discountPaise,
          taxPaise: q.taxPaise,
          totalPaise: q.totalPaise,
          depositPaise: q.depositPaise,
          policySnapshot: policy as unknown as Prisma.InputJsonValue,
          formCStatus: v.nationality === "IN" ? "NOT_REQUIRED" : "PENDING",
          adminNotes: v.notes || null,
          confirmedAt: now,
          createdById: admin.id,
        },
      });
      if (v.paid === "PAID") {
        await tx.payment.create({
          data: { bookingId: booking.id, provider: "OFFLINE", amountPaise: q.totalPaise, status: "CAPTURED", method: v.method || "offline", reference: v.reference || null, capturedAt: now, recordedById: admin.id },
        });
      }
      await afterConfirm(tx, booking.id, {
        paidPaise: v.paid === "PAID" ? q.totalPaise : null,
        paymentRef: v.paid === "PAID" ? (v.reference ? `${v.method || "offline"} ${v.reference}` : (v.method || "Paid offline")) : null,
        now,
        notifyGuest: v.notifyGuest,
        notifyOwner: false,
      });
      await tx.auditLog.create({
        data: { actorId: admin.id, actorRole: admin.role, action: "booking.create_manual", entityType: "Booking", entityId: booking.id, after: { code, source: v.source, from: v.from, to: v.to, totalPaise: q.totalPaise, paid: v.paid } },
      });
      return { ok: true as const, code, bookingId: booking.id, totalPaise: q.totalPaise };
    });
  } catch (e) {
    if (isOverlap(e)) return { ok: false, error: "Those nights are already booked or blocked for this residence.", field: "from" };
    throw e;
  }
}

/** A manual booking that was confirmed unpaid: record the money when it arrives (issues the invoice). */
export async function recordOfflinePayment(bookingId: string, p: { method: string; reference?: string | null }, admin: { id: string; role: "OWNER" | "MANAGER" }) {
  return db.$transaction(async (tx) => {
    const [b] = await tx.$queryRaw<{ id: string; status: string; totalPaise: number }[]>`SELECT id, status, "totalPaise" FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    if (!b || !["CONFIRMED", "CHECKED_IN", "COMPLETED"].includes(b.status)) return { ok: false as const, error: "Only a confirmed booking can be marked paid." };
    const paid = await tx.payment.count({ where: { bookingId, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] } } });
    if (paid) return { ok: false as const, error: "This booking already has a payment." };
    const now = new Date();
    await tx.payment.create({ data: { bookingId, provider: "OFFLINE", amountPaise: b.totalPaise, status: "CAPTURED", method: p.method, reference: p.reference || null, capturedAt: now, recordedById: admin.id } });
    await issueInvoice(tx, bookingId, { at: now, paidPaise: b.totalPaise, paymentRef: p.reference ? `${p.method} ${p.reference}` : p.method });
    await enqueue(tx, "ISSUE_INVOICE", { bookingId }, { dedupeKey: `invoice:${bookingId}` });
    await tx.auditLog.create({ data: { actorId: admin.id, actorRole: admin.role, action: "booking.record_payment", entityType: "Booking", entityId: bookingId, after: { amountPaise: b.totalPaise, method: p.method, reference: p.reference ?? null } } });
    return { ok: true as const };
  });
}
