import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { gateway } from "./gateway";
import type { RazorpayPayment, RazorpayRefund } from "./razorpay";
import { applyRefundStatus } from "./refunds";
import { settlePayment } from "./settle";

type Event = { event: string; payload: { payment?: { entity: RazorpayPayment }; refund?: { entity: RazorpayRefund } } };

export type WebhookResult = { status: number; body: Record<string, unknown> };

/**
 * Razorpay webhook (docs/PLAN.md §6.5). The raw body is verified against
 * X-Razorpay-Signature before anything is parsed; the event is stored before
 * it's processed (WebhookEvent, keyed by X-Razorpay-Event-Id) so a redelivery
 * is recognised and skipped. A processing error is recorded and answered with
 * 500, so Razorpay retries it.
 */
export async function handleRazorpayWebhook(raw: string, signature: string | null, eventIdHeader: string | null): Promise<WebhookResult> {
  if (!gateway().verifyWebhookSignature(raw, signature)) return { status: 400, body: { error: "bad signature" } };
  let evt: Event;
  try {
    evt = JSON.parse(raw);
  } catch {
    return { status: 400, body: { error: "bad json" } };
  }
  const id = eventIdHeader || `sha256:${createHash("sha256").update(raw).digest("hex")}`;
  await db.webhookEvent.createMany({ data: [{ id, provider: "razorpay", type: evt.event, payload: evt as unknown as Prisma.InputJsonValue }], skipDuplicates: true });
  // Claim it: only one delivery of the same event processes at a time, and a processed one never again.
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE "WebhookEvent" SET error = 'processing' WHERE id = ${id} AND "processedAt" IS NULL AND (error IS DISTINCT FROM 'processing' OR "receivedAt" < now() - interval '2 minutes')
    RETURNING id`;
  if (!claimed.length) return { status: 200, body: { ok: true, duplicate: true } };

  try {
    const result = await processEvent(evt);
    await db.webhookEvent.update({ where: { id }, data: { processedAt: new Date(), error: null } });
    return { status: 200, body: { ok: true, ...result } };
  } catch (e) {
    await db.webhookEvent.update({ where: { id }, data: { error: e instanceof Error ? e.message.slice(0, 2000) : String(e) } });
    return { status: 500, body: { error: "processing failed" } };
  }
}

async function processEvent(evt: Event): Promise<Record<string, unknown>> {
  switch (evt.event) {
    case "payment.captured":
    case "order.paid":
    case "payment.authorized":
    case "payment.failed": {
      const p = evt.payload.payment?.entity;
      if (!p) return { ignored: "no payment" };
      return { outcome: (await settlePayment(p)).outcome };
    }
    case "refund.processed":
    case "refund.failed": {
      const rf = evt.payload.refund?.entity;
      if (!rf) return { ignored: "no refund" };
      const key = rf.notes?.idempotencyKey ?? rf.receipt ?? undefined;
      const row = await db.refund.findFirst({ where: { OR: [{ razorpayRefundId: rf.id }, ...(key ? [{ idempotencyKey: key }] : [])] }, select: { id: true } });
      if (!row) return { ignored: "unknown refund" };
      await applyRefundStatus(row.id, { id: rf.id, status: evt.event === "refund.processed" ? "processed" : "failed" });
      return { refund: row.id };
    }
    default:
      return { ignored: evt.event };
  }
}

/**
 * Safety net for lost webhooks (every 10 minutes): ask Razorpay about recent
 * orders we haven't seen paid, and refunds still pending.
 */
export async function reconcilePayments(now = new Date()) {
  const since = new Date(now.getTime() - 3 * 864e5);
  const open = await db.payment.findMany({
    where: { provider: "RAZORPAY", status: { in: ["CREATED", "AUTHORIZED", "FAILED"] }, createdAt: { gte: since, lte: new Date(now.getTime() - 60_000) }, NOT: { razorpayOrderId: { contains: "#" } } },
    select: { razorpayOrderId: true },
    take: 100,
  });
  const stats = { checked: open.length, settled: 0, refundsChecked: 0, errors: 0 };
  for (const o of open) {
    try {
      if (!o.razorpayOrderId) continue;
      for (const p of await gateway().orderPayments(o.razorpayOrderId)) {
        if (p.status === "captured" || p.status === "refunded") {
          const r = await settlePayment(p);
          if (r.outcome !== "already") stats.settled++;
        }
      }
    } catch {
      stats.errors++;
    }
  }
  const pending = await db.refund.findMany({ where: { status: "PENDING", razorpayRefundId: { not: null }, createdAt: { lte: new Date(now.getTime() - 5 * 60_000) } }, select: { id: true, razorpayRefundId: true }, take: 100 });
  for (const r of pending) {
    try {
      const rf = await gateway().fetchRefund(r.razorpayRefundId!);
      await applyRefundStatus(r.id, rf);
      stats.refundsChecked++;
    } catch {
      stats.errors++;
    }
  }
  return stats;
}
