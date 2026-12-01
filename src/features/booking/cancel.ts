import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { notify } from "@/features/notifications/outbox";
import type { LineItem } from "@/features/pricing/quote";
import { checkInInstant, describeRefund, refundFor, type RefundComputation } from "@/features/payments/refund-policy";
import { createRefund } from "@/features/payments/refunds";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";
import { transition } from "./state-machine";

type Tx = Prisma.TransactionClient;

export type CancelPreview =
  | { ok: true; computation: RefundComputation; summary: string; paymentId: string }
  | { ok: false; reason: "NOT_CANCELLABLE" | "STARTED" | "NOT_PAID"; message: string };

/** What cancelling now would refund. The same function decides the real refund, inside the lock. */
export async function previewCancellation(tx: Tx, bookingId: string, now = new Date()): Promise<CancelPreview> {
  const b = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { status: true, checkIn: true, lineItems: true, policySnapshot: true, payments: { where: { status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] } }, orderBy: { capturedAt: "asc" }, select: { id: true, amountPaise: true, refunds: { where: { status: { not: "FAILED" } }, select: { amountPaise: true } } } } },
  });
  if (b.status !== "CONFIRMED") return { ok: false, reason: "NOT_CANCELLABLE", message: "This booking can't be cancelled online." };
  const policy = b.policySnapshot as unknown as BookingPolicy;
  const checkIn = b.checkIn.toISOString().slice(0, 10);
  if (now >= checkInInstant(checkIn, policy.checkInTime)) return { ok: false, reason: "STARTED", message: "Your stay has started. Get in touch and we'll help." };
  const pay = b.payments[0];
  if (!pay) return { ok: false, reason: "NOT_PAID", message: "We can't find the payment for this booking. Get in touch and we'll help." };
  const paid = pay.amountPaise - pay.refunds.reduce((s, r) => s + r.amountPaise, 0);
  const computation = refundFor({ lines: b.lineItems as unknown as LineItem[], checkIn, policy, paidPaise: paid, now });
  return { ok: true, computation, summary: describeRefund(computation), paymentId: pay.id };
}

/**
 * Cancel a confirmed booking under its frozen policy (docs/PLAN.md §6.6).
 * One transaction, booking row locked: the status change, the refund
 * record (keyed by booking, so it can only happen once), the guest's and
 * owner's messages. The dates are free for others as soon as it commits
 * (CANCELLED isn't covered by the no-overlap constraint).
 */
export async function cancelBooking(bookingId: string, by: { profileId: string | null; reason: string }, now = new Date()) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    const p = await previewCancellation(tx, bookingId, now);
    if (!p.ok) return p;
    await transition(tx, bookingId, "CANCELLED", { onlyFrom: ["CONFIRMED"], data: { cancelledAt: now, cancelReason: by.reason } });
    const refundId = await createRefund(tx, {
      bookingId,
      paymentId: p.paymentId,
      amountPaise: p.computation.refundPaise,
      reason: "GUEST_CANCELLATION",
      idempotencyKey: `cancel:${bookingId}`,
      computation: p.computation,
      initiatedById: by.profileId,
    });
    const extra = { refundPaise: p.computation.refundPaise, refundSummary: p.summary };
    await notify(tx, bookingId, "booking_cancelled", { extra });
    await notify(tx, bookingId, "owner_cancellation", { extra });
    await tx.auditLog.create({ data: { actorId: by.profileId, action: "booking.cancel", entityType: "Booking", entityId: bookingId, after: { reason: by.reason, refundPaise: p.computation.refundPaise } as Prisma.InputJsonValue } });
    return { ...p, refundId };
  });
}
