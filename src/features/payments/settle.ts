import "server-only";
import type { BookingStatus, Prisma } from "@/generated/prisma/client";
import { isOverlap } from "@/features/booking/hold";
import { transition } from "@/features/booking/state-machine";
import { issueInvoice } from "@/features/invoices/issue";
import { enqueue } from "@/features/jobs/queue";
import { notify } from "@/features/notifications/outbox";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";
import { checkInInstant } from "./refund-policy";
import { createRefund } from "./refunds";
import type { RazorpayPayment } from "./razorpay";

type Tx = Prisma.TransactionClient;

export type SettleOutcome =
  | "confirmed" // this payment confirmed the booking
  | "late_confirmed" // paid after the hold ended, dates still free: confirmed
  | "already" // seen before; nothing to do
  | "late_refund" // paid after the hold ended and the dates were taken: refunding in full
  | "duplicate_refund" // the booking was already paid: refunding this one in full
  | "mismatch_refund" // paid an out-of-date amount: refunding in full
  | "pending" // authorised but not captured yet
  | "failed"
  | "unknown"; // not an order we created

const CONFIRMED_LIKE: BookingStatus[] = ["CONFIRMED", "CHECKED_IN", "COMPLETED"];

/**
 * The one place a payment turns into a booking (docs/PLAN.md §6.4). Called
 * from the checkout's verify call, from webhooks and from reconciliation,
 * in any order and any number of times: the booking row is locked
 * (SELECT … FOR UPDATE), and a payment that's already been settled is a no-op.
 *
 *   HELD                        → CONFIRMED
 *   EXPIRED / never-paid CANCELLED → CONFIRMED if the dates are still free,
 *                                 else a full LATE_PAYMENT_CONFLICT refund
 *   already paid                → full DUPLICATE_PAYMENT refund
 *   amount ≠ booking total      → full AMOUNT_MISMATCH refund
 *
 * Confirming does everything else in the same transaction: the gapless
 * invoice number, the offer-code redemption, the guest's and owner's
 * messages, and the scheduled reminder and thank-you.
 */
export async function settlePayment(p: RazorpayPayment): Promise<{ outcome: SettleOutcome; bookingId?: string; code?: string }> {
  if (!p.order_id) return { outcome: "unknown" };
  const row = await db.payment.findUnique({ where: { razorpayOrderId: p.order_id }, select: { id: true, bookingId: true } });
  if (!row) return { outcome: "unknown" };

  if (p.status === "failed") return { ...(await recordFailure(row.id, p)), bookingId: row.bookingId };
  if (p.status === "authorized" || p.status === "created") {
    await db.payment.updateMany({ where: { id: row.id, status: { in: ["CREATED", "FAILED"] } }, data: { status: "AUTHORIZED", razorpayPaymentId: p.id, method: p.method } });
    return { outcome: "pending", bookingId: row.bookingId };
  }
  // captured (or already refunded on Razorpay's side: still money we received).

  return db.$transaction(
    async (tx) => {
      const [b] = await tx.$queryRaw<{ id: string; code: string; status: BookingStatus; totalPaise: number; confirmedAt: Date | null; unitId: string; checkIn: Date; checkOut: Date }[]>`
        SELECT id, code, status, "totalPaise", "confirmedAt", "unitId", "checkIn", "checkOut" FROM "Booking" WHERE id = ${row.bookingId} FOR UPDATE`;
      const pay = await tx.payment.findUniqueOrThrow({ where: { id: row.id } });
      const base = { bookingId: b.id, code: b.code };

      // Seen before: this exact payment was already captured and acted on.
      if (pay.razorpayPaymentId === p.id && (pay.status === "CAPTURED" || pay.status === "REFUNDED" || pay.status === "PARTIALLY_REFUNDED")) return { outcome: "already" as const, ...base };
      // A different payment on this order was already captured: Razorpay allows one per order, so this is a retry of the same money under a new id. Refund it.
      const otherOnOrder = pay.status === "CAPTURED" && pay.razorpayPaymentId && pay.razorpayPaymentId !== p.id;

      const now = new Date();
      let paymentId = pay.id;
      if (otherOnOrder) {
        paymentId = (await tx.payment.create({ data: { bookingId: b.id, razorpayOrderId: `${p.order_id}#${p.id}`, razorpayPaymentId: p.id, amountPaise: p.amount, status: "CAPTURED", method: p.method, capturedAt: now, raw: p as unknown as Prisma.InputJsonValue } })).id;
      } else {
        await tx.payment.update({ where: { id: pay.id }, data: { razorpayPaymentId: p.id, status: "CAPTURED", method: p.method, capturedAt: now, amountPaise: p.amount, failureCode: null, failureReason: null, raw: p as unknown as Prisma.InputJsonValue } });
      }
      const refund = async (reason: "LATE_PAYMENT_CONFLICT" | "DUPLICATE_PAYMENT" | "AMOUNT_MISMATCH") => {
        const id = await createRefund(tx, { bookingId: b.id, paymentId, amountPaise: p.amount, reason, idempotencyKey: `${reason}:${p.id}` });
        if (reason === "LATE_PAYMENT_CONFLICT") await notify(tx, b.id, "payment_issue_late_refund", { key: id ?? p.id, extra: { refundPaise: p.amount } });
      };

      const alreadyPaid = otherOnOrder || CONFIRMED_LIKE.includes(b.status) || b.status === "REFUNDED" || (b.status === "CANCELLED" && b.confirmedAt);
      if (alreadyPaid) {
        await refund("DUPLICATE_PAYMENT");
        return { outcome: "duplicate_refund" as const, ...base };
      }
      if (p.amount !== b.totalPaise) {
        await refund("AMOUNT_MISMATCH");
        return { outcome: "mismatch_refund" as const, ...base };
      }

      const confirmData = { confirmedAt: now, holdExpiresAt: null };
      if (b.status === "HELD") {
        // A HELD row still holds its dates (even a minute past expiry), so this can't collide.
        await transition(tx, b.id, "CONFIRMED", { onlyFrom: ["HELD"], data: confirmData });
        await afterConfirm(tx, b.id, { paidPaise: p.amount, paymentRef: p.id, now });
        return { outcome: "confirmed" as const, ...base };
      }

      // EXPIRED, or CANCELLED before it was ever paid: try to take the dates back.
      // Stale holds by others on these dates don't count against us.
      await tx.$queryRaw`SELECT release_stale_holds(${b.unitId}, ${b.checkIn}::date, ${b.checkOut}::date)`;
      await tx.$executeRawUnsafe("SAVEPOINT late_payment");
      try {
        await transition(tx, b.id, "CONFIRMED", { onlyFrom: ["EXPIRED", "CANCELLED"], data: { ...confirmData, cancelledAt: null, cancelReason: null } });
      } catch (e) {
        if (!isOverlap(e)) throw e;
        await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT late_payment");
        await refund("LATE_PAYMENT_CONFLICT");
        return { outcome: "late_refund" as const, ...base };
      }
      await tx.$executeRawUnsafe("RELEASE SAVEPOINT late_payment");
      await afterConfirm(tx, b.id, { paidPaise: p.amount, paymentRef: p.id, now });
      return { outcome: "late_confirmed" as const, ...base };
    },
    { timeout: 20_000 },
  );
}

/**
 * Everything that happens when a booking becomes confirmed, inside the
 * confirming transaction. Also used for phone and walk-in bookings, which
 * may be unpaid (no invoice until a payment is recorded) and don't alert the owner.
 */
export async function afterConfirm(tx: Tx, bookingId: string, o: { paidPaise: number | null; paymentRef: string | null; now: Date; notifyGuest?: boolean; notifyOwner?: boolean }) {
  const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { id: true, guestId: true, couponId: true, checkIn: true, checkOut: true, policySnapshot: true } });
  if (o.paidPaise != null) {
    await issueInvoice(tx, b.id, { at: o.now, paidPaise: o.paidPaise, paymentRef: o.paymentRef });
    await enqueue(tx, "ISSUE_INVOICE", { bookingId: b.id }, { dedupeKey: `invoice:${b.id}` });
  }
  if (b.couponId) {
    await tx.couponRedemption.createMany({ data: [{ couponId: b.couponId, bookingId: b.id, guestId: b.guestId }], skipDuplicates: true });
  }
  if (o.notifyGuest === false) return;
  await notify(tx, b.id, "booking_confirmed");
  if (o.notifyOwner !== false) await notify(tx, b.id, "owner_new_booking");
  const policy = b.policySnapshot as unknown as BookingPolicy;
  const checkIn = b.checkIn.toISOString().slice(0, 10);
  const checkOut = b.checkOut.toISOString().slice(0, 10);
  const reminderAt = new Date(checkInInstant(checkIn, policy?.checkInTime ?? "14:00").getTime() - 48 * 3_600_000);
  // Only if it's still more than an hour away; a last-minute booking just got its confirmation.
  if (reminderAt.getTime() > o.now.getTime() + 3_600_000) await notify(tx, b.id, "arrival_reminder_48h", { sendAfter: reminderAt });
  // The evening of check-out day, 6 pm India time.
  await notify(tx, b.id, "post_stay_thanks", { sendAfter: checkInInstant(checkOut, "18:00") });
}

async function recordFailure(paymentRowId: string, p: RazorpayPayment): Promise<{ outcome: SettleOutcome }> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.payment.updateMany({
      where: { id: paymentRowId, status: { in: ["CREATED", "AUTHORIZED", "FAILED"] } },
      data: { status: "FAILED", razorpayPaymentId: p.id, method: p.method, failureCode: p.error_code, failureReason: p.error_description },
    });
    if (count) {
      const { bookingId } = await tx.payment.findUniqueOrThrow({ where: { id: paymentRowId }, select: { bookingId: true } });
      // One alert per booking (the outbox dedupes), not one per attempt.
      await notify(tx, bookingId, "owner_payment_failed", { extra: { reason: p.error_description ?? p.error_code ?? undefined } });
    }
    return { outcome: "failed" };
  });
}
