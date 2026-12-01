import "server-only";
import type { Prisma, RefundReason } from "@/generated/prisma/client";
import { issueCreditNote } from "@/features/invoices/credit-note";
import { enqueue } from "@/features/jobs/queue";
import { notify } from "@/features/notifications/outbox";
import { db } from "@/lib/db";
import { gateway } from "./gateway";
import { RazorpayError, type RazorpayRefund } from "./razorpay";

type Tx = Prisma.TransactionClient;

/**
 * Record a refund and queue it, inside the caller's transaction. The
 * idempotency key is derived from what the refund is for (this payment, this
 * reason), so the same event processed twice can't create two refunds.
 * Razorpay is called later, by the PROCESS_REFUND job, never inside a
 * database transaction.
 */
export async function createRefund(
  tx: Tx,
  r: { bookingId: string; paymentId: string; amountPaise: number; reason: RefundReason; idempotencyKey: string; computation?: unknown; initiatedById?: string | null },
) {
  if (r.amountPaise <= 0) return null;
  const rows = await tx.refund.createManyAndReturn({
    data: [{
      bookingId: r.bookingId,
      paymentId: r.paymentId,
      amountPaise: r.amountPaise,
      reason: r.reason,
      idempotencyKey: r.idempotencyKey,
      computation: (r.computation ?? undefined) as Prisma.InputJsonValue | undefined,
      initiatedById: r.initiatedById ?? null,
    }],
    skipDuplicates: true,
    select: { id: true },
  });
  const id = rows[0]?.id ?? (await tx.refund.findUniqueOrThrow({ where: { idempotencyKey: r.idempotencyKey }, select: { id: true } })).id;
  await enqueue(tx, "PROCESS_REFUND", { refundId: id }, { dedupeKey: `refund:${id}`, maxAttempts: 8 });
  return id;
}

/** PROCESS_REFUND job: ask Razorpay to refund (idempotently), then record what it says. */
export async function processRefund(refundId: string) {
  const r = await db.refund.findUnique({ where: { id: refundId }, include: { payment: { select: { razorpayPaymentId: true, provider: true } } } });
  if (!r || r.status !== "PENDING") return;
  if (r.payment.provider === "OFFLINE") {
    // Paid to you directly, so it's refunded the same way: the admin marks it done (markRefundedOffline).
    await db.refund.update({ where: { id: r.id }, data: { error: "Paid offline: refund the guest yourself, then mark it refunded." } });
    return;
  }
  if (!r.payment.razorpayPaymentId) throw new Error(`Refund ${r.id}: payment has no Razorpay id yet`);
  let rf: RazorpayRefund;
  try {
    rf = r.razorpayRefundId
      ? await gateway().fetchRefund(r.razorpayRefundId)
      : await gateway().refund(r.payment.razorpayPaymentId, r.amountPaise, r.idempotencyKey, { bookingId: r.bookingId, reason: r.reason });
  } catch (e) {
    await db.refund.update({ where: { id: r.id }, data: { error: e instanceof Error ? e.message : String(e) } });
    if (e instanceof RazorpayError && !e.retryable) {
      await applyRefundStatus(r.id, { id: r.razorpayRefundId, status: "failed" });
      return;
    }
    throw e;
  }
  await applyRefundStatus(r.id, rf);
}

/**
 * Bring our Refund row in line with Razorpay's view (from the job, a
 * refund.* webhook, or reconciliation). Processed → the payment shows as
 * (partly) refunded, a cancelled booking becomes REFUNDED once nothing is
 * pending, and the guest is told. Safe to call repeatedly.
 */
export async function applyRefundStatus(refundId: string, rf: { id: string | null; status: RazorpayRefund["status"] }) {
  await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string; status: string; bookingId: string; paymentId: string }[]>`
      SELECT id, status, "bookingId", "paymentId" FROM "Refund" WHERE id = ${refundId} FOR UPDATE`;
    if (!row) return;
    if (rf.id) await tx.refund.update({ where: { id: refundId }, data: { razorpayRefundId: rf.id } });
    if (row.status !== "PENDING" || rf.status === "pending") return;

    if (rf.status === "failed") {
      await tx.refund.update({ where: { id: refundId }, data: { status: "FAILED" } });
      return;
    }
    await tx.refund.update({ where: { id: refundId }, data: { status: "PROCESSED", processedAt: new Date(), error: null } });

    const pay = await tx.payment.findUniqueOrThrow({ where: { id: row.paymentId }, include: { refunds: { where: { status: "PROCESSED" }, select: { amountPaise: true } } } });
    const refunded = pay.refunds.reduce((s, x) => s + x.amountPaise, 0);
    await tx.payment.update({ where: { id: pay.id }, data: { status: refunded >= pay.amountPaise ? "REFUNDED" : "PARTIALLY_REFUNDED" } });

    await issueCreditNote(tx, refundId);
    const pending = await tx.refund.count({ where: { bookingId: row.bookingId, status: "PENDING" } });
    if (!pending) await tx.booking.updateMany({ where: { id: row.bookingId, status: "CANCELLED" }, data: { status: "REFUNDED" } });

    const r = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, select: { amountPaise: true, reason: true } });
    // The late-payment message already told the guest a full refund is coming; others hear when it's sent.
    if (r.reason !== "LATE_PAYMENT_CONFLICT") await notify(tx, row.bookingId, "refund_issued", { key: refundId, extra: { refundPaise: r.amountPaise } });
  });
}
