import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { notify } from "@/features/notifications/outbox";
import type { LineItem } from "@/features/pricing/quote";
import { checkInInstant, describeRefund, refundFor, type RefundComputation } from "@/features/payments/refund-policy";
import { createRefund } from "@/features/payments/refunds";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { transition } from "./state-machine";

type Tx = Prisma.TransactionClient;

export type CancelPreview =
  | { ok: true; computation: RefundComputation; summary: string; paymentId: string | null; refundablePaise: number }
  | { ok: false; reason: "NOT_CANCELLABLE" | "STARTED" | "NOT_PAID"; message: string };

/**
 * What cancelling now would refund under the booking's frozen policy. The
 * same function decides the real refund, inside the lock. `admin` relaxes
 * the guest-only limits: an admin can cancel after check-in time, and cancel
 * a phone booking that hasn't been paid.
 */
export async function previewCancellation(tx: Tx, bookingId: string, now = new Date(), admin = false): Promise<CancelPreview> {
  const b = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      status: true, checkIn: true, lineItems: true, policySnapshot: true,
      payments: { where: { status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] } }, orderBy: { capturedAt: "asc" }, select: { id: true, amountPaise: true, refunds: { where: { status: { not: "FAILED" } }, select: { amountPaise: true } } } },
    },
  });
  const allowed = admin ? ["CONFIRMED", "CHECKED_IN"] : ["CONFIRMED"];
  if (!allowed.includes(b.status)) return { ok: false, reason: "NOT_CANCELLABLE", message: "This booking can't be cancelled online." };
  const policy = b.policySnapshot as unknown as BookingPolicy;
  const checkIn = b.checkIn.toISOString().slice(0, 10);
  if (!admin && now >= checkInInstant(checkIn, policy.checkInTime)) return { ok: false, reason: "STARTED", message: "Your stay has started. Get in touch and we'll help." };
  const pay = b.payments[0];
  if (!pay && !admin) return { ok: false, reason: "NOT_PAID", message: "We can't find the payment for this booking. Get in touch and we'll help." };
  const paid = pay ? pay.amountPaise - pay.refunds.reduce((s, r) => s + r.amountPaise, 0) : 0;
  const computation = refundFor({ lines: b.lineItems as unknown as LineItem[], checkIn, policy, paidPaise: paid, now });
  return { ok: true, computation, summary: describeRefund(computation), paymentId: pay?.id ?? null, refundablePaise: paid };
}

/**
 * Cancel a booking (docs/PLAN.md §6.6). One transaction, booking row locked:
 * the status change, the refund record (keyed by booking, so it can only
 * happen once), the guest's and owner's messages, and an audit entry. The
 * dates are free for others as soon as it commits.
 *
 * Guests always get the policy amount. An admin may instead refund a
 * different amount (`refundPaise`, never more than was paid) and choose
 * whether the guest is told.
 */
export async function cancelBooking(
  bookingId: string,
  by: { profileId: string | null; role?: "OWNER" | "MANAGER" | null; reason: string },
  now = new Date(),
  opts: { admin?: boolean; refundPaise?: number; notifyGuest?: boolean } = {},
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    const p = await previewCancellation(tx, bookingId, now, opts.admin ?? false);
    if (!p.ok) return p;
    const override = opts.refundPaise != null && opts.refundPaise !== p.computation.refundPaise;
    const amount = Math.max(0, Math.min(p.refundablePaise, opts.refundPaise ?? p.computation.refundPaise));
    const computation = override ? { ...p.computation, refundPaise: amount, override: { by: by.profileId, policyAmountPaise: p.computation.refundPaise } } : p.computation;
    const summary = override ? `Refund of ${formatINR(amount)}, agreed with you.` : p.summary;

    await transition(tx, bookingId, "CANCELLED", { onlyFrom: ["CONFIRMED", "CHECKED_IN"], data: { cancelledAt: now, cancelReason: by.reason } });
    const refundId = p.paymentId
      ? await createRefund(tx, { bookingId, paymentId: p.paymentId, amountPaise: amount, reason: "GUEST_CANCELLATION", idempotencyKey: `cancel:${bookingId}`, computation, initiatedById: by.profileId })
      : null;
    const extra = { refundPaise: amount, refundSummary: summary };
    if (opts.notifyGuest !== false) await notify(tx, bookingId, "booking_cancelled", { extra });
    await notify(tx, bookingId, "owner_cancellation", { extra });
    await tx.auditLog.create({
      data: { actorId: by.profileId, actorRole: by.role ?? null, action: "booking.cancel", entityType: "Booking", entityId: bookingId, after: { reason: by.reason, refundPaise: amount, override } as Prisma.InputJsonValue },
    });
    return { ...p, computation: computation as RefundComputation, summary, refundId };
  });
}
