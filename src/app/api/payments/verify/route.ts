import { after } from "next/server";
import { z } from "zod";
import { loadCheckout } from "@/features/booking/checkout";
import { runBookingJobs } from "@/features/jobs/booking-jobs";
import { gateway } from "@/features/payments/gateway";
import { settlePayment } from "@/features/payments/settle";
import { clientKey } from "@/lib/client-key";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { reportError } from "@/features/monitoring/report";

const body = z.object({
  code: z.string().max(20),
  razorpay_order_id: z.string().max(64),
  razorpay_payment_id: z.string().max(64),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/),
});
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/payments/verify — what Razorpay Checkout's success handler
 * calls. The signature proves the response came from Razorpay; even so the
 * payment's state is then fetched from Razorpay itself before anything is
 * confirmed. The webhook usually gets there first; either way the booking
 * is confirmed exactly once (settlePayment is idempotent).
 */
export async function POST(request: Request) {
  const limit = await rateLimit(`verify:${clientKey(request)}`, 30, 10 * 60);
  if (!limit.allowed) return json({ ok: false, message: "Too many attempts." }, 429);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, message: "Invalid payment response." }, 400);
  const { code, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;

  const c = await loadCheckout(code);
  if (!c) return json({ ok: false, message: "Unknown booking." }, 404);
  const pay = await db.payment.findUnique({ where: { razorpayOrderId: orderId }, select: { id: true, bookingId: true } });
  if (!pay || pay.bookingId !== c.id) return json({ ok: false, message: "That payment isn't for this booking." }, 400);
  if (!gateway().verifyCheckoutSignature(orderId, paymentId, signature)) return json({ ok: false, message: "We couldn't verify that payment." }, 400);
  await db.payment.update({ where: { id: pay.id }, data: { clientVerifiedAt: new Date() } });

  try {
    const p = await gateway().fetchPayment(paymentId);
    if (p.order_id !== orderId) return json({ ok: false, message: "That payment isn't for this booking." }, 400);
    const r = await settlePayment(p);
    after(() => runBookingJobs(30_000).catch((e) => reportError(e, "jobs")));
    return json({ ok: true, outcome: r.outcome, next: `/checkout/${code}` });
  } catch (e) {
    // Razorpay unreachable: the webhook or reconciliation will confirm it. The page shows "confirming".
    reportError(e, "payments.verify", { booking: code });
    return json({ ok: true, outcome: "pending", next: `/checkout/${code}` });
  }
}
