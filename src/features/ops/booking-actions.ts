"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { cancelBooking } from "@/features/booking/cancel";
import { createManualBooking, manualQuote, manualSchema, recordOfflinePayment, type ManualInput } from "@/features/booking/manual";
import { transition, TransitionError } from "@/features/booking/state-machine";
import { runBookingJobs } from "@/features/jobs/booking-jobs";
import { enqueue } from "@/features/jobs/queue";
import { notify } from "@/features/notifications/outbox";
import { applyRefundStatus, createRefund } from "@/features/payments/refunds";
import { ActionError } from "@/lib/action-result";
import { decryptPII } from "@/lib/crypto";
import { todayIST } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { storage } from "@/lib/storage";
import { reportError } from "@/features/monitoring/report";

const refresh = (code: string) => {
  revalidatePath(`/admin/bookings/${code}`);
  revalidatePath("/admin/bookings");
  revalidatePath("/admin/calendar");
  revalidatePath("/admin");
};
const runJobsSoon = () => after(() => runBookingJobs(30_000).catch((e) => reportError(e, "jobs")));

async function find(code: string) {
  const b = await db.booking.findUnique({ where: { code }, select: { id: true, status: true, checkIn: true, checkOut: true, depositPaise: true } });
  if (!b) throw new ActionError("That booking doesn't exist.");
  return b;
}

/** Guest has arrived. Allowed from the day before check-in (early arrivals). */
export async function checkIn(code: string) {
  return guarded("bookings.checkin", async (admin) => {
    const b = await find(code);
    const ci = b.checkIn.toISOString().slice(0, 10);
    const today = todayIST();
    if (ci > today && new Date(`${ci}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime() > 864e5) throw new ActionError("Check-in is more than a day away.");
    await db
      .$transaction(async (tx) => {
        await transition(tx, b.id, "CHECKED_IN", { onlyFrom: ["CONFIRMED"], data: { checkedInAt: new Date() } });
        await audit(tx, admin, "booking.check_in", { type: "Booking", id: b.id });
      })
      .catch(stale);
    refresh(code);
    return {};
  });
}

export async function checkOut(code: string) {
  return guarded("bookings.checkout", async (admin) => {
    const b = await find(code);
    await db
      .$transaction(async (tx) => {
        await transition(tx, b.id, "COMPLETED", { onlyFrom: ["CHECKED_IN"], data: { completedAt: new Date() } });
        await audit(tx, admin, "booking.check_out", { type: "Booking", id: b.id });
      })
      .catch(stale);
    refresh(code);
    return {};
  });
}

const cancelSchema = z.object({
  mode: z.enum(["policy", "full", "none", "custom"]),
  customPaise: z.number().int().min(0).optional(),
  reason: z.string().trim().min(3, "Say why, for the record").max(500),
  notifyGuest: z.boolean(),
});

/** Cancel on the guest's behalf (or yours). Refund by policy, in full, none, or an agreed amount. Owner only. */
export async function cancelAsAdmin(code: string, input: z.infer<typeof cancelSchema>) {
  return guarded("refunds.issue", async (admin) => {
    const v = cancelSchema.parse(input);
    const b = await find(code);
    const refundPaise = v.mode === "policy" ? undefined : v.mode === "full" ? Number.MAX_SAFE_INTEGER : v.mode === "none" ? 0 : (v.customPaise ?? 0);
    const r = await cancelBooking(b.id, { profileId: admin.id, role: admin.role, reason: v.reason }, new Date(), { admin: true, refundPaise, notifyGuest: v.notifyGuest });
    if (!r.ok) throw new ActionError(r.message);
    runJobsSoon();
    refresh(code);
    return { refundPaise: r.computation.refundPaise };
  });
}

const refundSchema = z.object({
  amountPaise: z.number().int().min(100, "At least ₹1"),
  reason: z.enum(["ADMIN_MANUAL", "DEPOSIT_RETURN"]),
  note: z.string().trim().max(500).optional(),
  nonce: z.uuid(),
});

/** A refund outside cancellation: a goodwill amount, or the deposit back after check-out. Owner only. */
export async function issueRefund(code: string, input: z.infer<typeof refundSchema>) {
  return guarded("refunds.issue", async (admin) => {
    const v = refundSchema.parse(input);
    const b = await find(code);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${b.id} FOR UPDATE`;
      const pays = await tx.payment.findMany({
        where: { bookingId: b.id, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] } },
        orderBy: { capturedAt: "asc" },
        select: { id: true, amountPaise: true, refunds: { where: { status: { not: "FAILED" } }, select: { amountPaise: true } } },
      });
      const pay = pays.map((p) => ({ ...p, left: p.amountPaise - p.refunds.reduce((s, r) => s + r.amountPaise, 0) })).find((p) => p.left >= v.amountPaise);
      if (!pay) throw new ActionError("That's more than is left to refund on any payment for this booking.");
      if (v.reason === "DEPOSIT_RETURN" && v.amountPaise > b.depositPaise) throw new ActionError("That's more than the deposit.");
      const id = await createRefund(tx, { bookingId: b.id, paymentId: pay.id, amountPaise: v.amountPaise, reason: v.reason, idempotencyKey: `admin:${v.nonce}`, computation: { note: v.note ?? null }, initiatedById: admin.id });
      await audit(tx, admin, "refund.create", { type: "Booking", id: b.id }, undefined, { refundId: id, ...v });
    });
    runJobsSoon();
    refresh(code);
    return {};
  });
}

/** Try a failed refund again (e.g. after topping up the Razorpay balance). */
export async function retryRefund(code: string, refundId: string) {
  return guarded("refunds.issue", async (admin) => {
    await db.$transaction(async (tx) => {
      const { count } = await tx.refund.updateMany({ where: { id: refundId, status: "FAILED" }, data: { status: "PENDING", error: null } });
      if (!count) throw new ActionError("Only a failed refund can be retried.");
      await enqueue(tx, "PROCESS_REFUND", { refundId }, { dedupeKey: `refund:${refundId}:retry:${Date.now()}`, maxAttempts: 8 });
      await audit(tx, admin, "refund.retry", { type: "Refund", id: refundId });
    });
    runJobsSoon();
    refresh(code);
    return {};
  });
}

/** Refunds of offline payments are made by you; this records that it's done (and issues the credit note). */
export async function markRefundedOffline(code: string, refundId: string, reference: string) {
  return guarded("refunds.issue", async (admin) => {
    const r = await db.refund.findUnique({ where: { id: refundId }, select: { status: true, computation: true, payment: { select: { provider: true } } } });
    if (!r || r.status !== "PENDING" || r.payment.provider !== "OFFLINE") throw new ActionError("Only a pending refund of an offline payment can be marked done.");
    const computation = { ...((r.computation as object | null) ?? {}), offlineReference: reference.trim().slice(0, 80) };
    await db.refund.update({ where: { id: refundId }, data: { error: null, computation } });
    await applyRefundStatus(refundId, { id: null, status: "processed" });
    await db.$transaction((tx) => audit(tx, admin, "refund.mark_offline", { type: "Refund", id: refundId }, undefined, { reference }));
    runJobsSoon();
    refresh(code);
    return {};
  });
}

export async function saveNotes(code: string, notes: string) {
  return guarded("bookings.notes", async (admin) => {
    const b = await find(code);
    await db.$transaction(async (tx) => {
      const before = await tx.booking.findUniqueOrThrow({ where: { id: b.id }, select: { adminNotes: true } });
      await tx.booking.update({ where: { id: b.id }, data: { adminNotes: notes.trim().slice(0, 4000) || null } });
      await audit(tx, admin, "booking.notes", { type: "Booking", id: b.id }, before, { adminNotes: notes.trim().slice(0, 4000) });
    });
    refresh(code);
    return {};
  });
}

export async function markFormCSubmitted(code: string, reference: string) {
  return guarded("bookings.formc", async (admin) => {
    const b = await find(code);
    const ref = reference.trim();
    if (ref.length < 3) throw new ActionError("Enter the FRRO application or reference number.");
    await db.$transaction(async (tx) => {
      await tx.booking.update({ where: { id: b.id }, data: { formCStatus: "SUBMITTED", formCSubmittedAt: new Date(), formCReference: ref.slice(0, 80) } });
      await audit(tx, admin, "booking.formc_submitted", { type: "Booking", id: b.id }, undefined, { reference: ref });
    });
    refresh(code);
    return {};
  });
}

/** Passport and visa numbers, decrypted for copying into the FRRO form. Every view is logged. */
export async function revealFormC(code: string) {
  return guarded("bookings.formc", async (admin) => {
    const b = await find(code);
    const f = await db.formCRecord.findUnique({ where: { bookingId: b.id }, select: { passportNumberEnc: true, visaNumberEnc: true } });
    if (!f) throw new ActionError("No Form C details for this booking.");
    const key = Buffer.from(env("pii").PII_ENCRYPTION_KEY, "base64");
    await db.$transaction((tx) => audit(tx, admin, "formc.reveal", { type: "Booking", id: b.id }));
    return { passport: decryptPII(f.passportNumberEnc, key), visa: f.visaNumberEnc ? decryptPII(f.visaNumberEnc, key) : null };
  });
}

/** A 60-second link to one ID document. Every view is logged. */
export async function documentLink(code: string, documentId: string) {
  return guarded("bookings.documents", async (admin) => {
    const b = await find(code);
    const d = await db.guestDocument.findFirst({ where: { id: documentId, bookingId: b.id, purgedAt: null }, select: { storageKey: true, kind: true } });
    if (!d) throw new ActionError("That document has been deleted.");
    const url = await storage().signedUrl("guest-docs", d.storageKey, 60);
    await db.$transaction((tx) => audit(tx, admin, "document.view", { type: "Booking", id: b.id }, undefined, { documentId, kind: d.kind }));
    return { url };
  });
}

export async function resendConfirmation(code: string) {
  return guarded("bookings.resend", async (admin) => {
    const b = await find(code);
    if (!["CONFIRMED", "CHECKED_IN"].includes(b.status)) throw new ActionError("Only a confirmed booking has a confirmation to resend.");
    const ids = await db.$transaction(async (tx) => {
      const n = await notify(tx, b.id, "booking_confirmed", { key: `resend-${Date.now()}` });
      await audit(tx, admin, "booking.resend_confirmation", { type: "Booking", id: b.id });
      return n;
    });
    if (!ids.length) throw new ActionError("The guest has no email or verified WhatsApp number on file.");
    runJobsSoon();
    refresh(code);
    return { sent: ids.length };
  });
}

export async function recordPayment(code: string, method: string, reference: string) {
  return guarded("bookings.payment", async (admin) => {
    const b = await find(code);
    if (!method.trim()) throw new ActionError("How was it paid?");
    const r = await recordOfflinePayment(b.id, { method: method.trim().slice(0, 40), reference: reference.trim() || null }, admin);
    if (!r.ok) throw new ActionError(r.error);
    runJobsSoon();
    refresh(code);
    return {};
  });
}

/** Price preview for the manual booking form. */
export async function previewManual(input: ManualInput) {
  return guarded("bookings.create", async () => {
    const v = manualSchema.safeParse(input);
    if (!v.success) throw new ActionError(v.error.issues[0].message);
    const q = await manualQuote(v.data.unitId, v.data);
    if (!q.ok) throw new ActionError(q.error);
    return { totalPaise: q.quote.totalPaise, lines: q.quote.lines, nights: q.quote.nights };
  });
}

export async function createManual(input: ManualInput) {
  return guarded("bookings.create", async (admin) => {
    const r = await createManualBooking(input, admin);
    if (!r.ok) throw new ActionError(r.error, r.field ? { fieldErrors: { [r.field]: r.error } } : {});
    runJobsSoon();
    revalidatePath("/admin/bookings");
    revalidatePath("/admin/calendar");
    return { code: r.code };
  });
}

/** A transition that lost a race (someone else changed the booking first) reads as a calm message. */
function stale(e: unknown): never {
  if (e instanceof TransitionError) throw new ActionError("This booking changed in the meantime. Reload and try again.");
  throw e;
}
