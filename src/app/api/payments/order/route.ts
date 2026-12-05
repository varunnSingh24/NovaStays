import { after } from "next/server";
import { z } from "zod";
import { loadCheckout } from "@/features/booking/checkout";
import { detailsComplete } from "@/features/booking/details";
import { gateway } from "@/features/payments/gateway";
import { RazorpayError } from "@/features/payments/razorpay";
import { clientKey } from "@/lib/client-key";
import { formatDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { reportError } from "@/features/monitoring/report";

const body = z.object({ code: z.string().max(20) });
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/payments/order — start paying for a hold (docs/PLAN.md §6.3).
 * Only the browser that made the hold, or the guest it belongs to, can pay.
 * The amount is the booking's server-side total, never the request's. An
 * unpaid order for the same amount is reused (a reopened payment window
 * shouldn't create a second order); a changed amount gets a new order.
 * Razorpay Checkout's own timer is set to the hold's remaining time.
 */
export async function POST(request: Request) {
  const limit = await rateLimit(`pay:${clientKey(request)}`, 20, 10 * 60);
  if (!limit.allowed) return json({ ok: false, message: "Too many attempts. Wait a few minutes and try again." }, 429);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, message: "Unknown booking." }, 400);

  const c = await loadCheckout(parsed.data.code);
  if (!c) return json({ ok: false, message: "Unknown booking." }, 404);
  if (c.status !== "HELD" || !c.live || !c.holdExpiresAt) return json({ ok: false, message: c.status === "CONFIRMED" ? "This booking is already paid." : "Your hold has ended." }, 409);
  if (!detailsComplete(c)) return json({ ok: false, message: "Complete your details first." }, 409);
  const secondsLeft = Math.floor((Date.parse(c.holdExpiresAt) - Date.now()) / 1000);
  if (secondsLeft < 30) return json({ ok: false, message: "Your hold is about to end. Check the dates again to start a new one." }, 409);

  let payment = await db.payment.findFirst({ where: { bookingId: c.id, status: "CREATED", amountPaise: c.totalPaise }, orderBy: { createdAt: "desc" }, select: { razorpayOrderId: true } });
  if (!payment) {
    try {
      const order = await gateway().createOrder({ amountPaise: c.totalPaise, receipt: c.code, notes: { bookingId: c.id, code: c.code } });
      payment = await db.payment.create({ data: { bookingId: c.id, razorpayOrderId: order.id, amountPaise: order.amount, status: "CREATED" }, select: { razorpayOrderId: true } });
    } catch (e) {
      reportError(e, "payments.order", { booking: c.code, gateway: e instanceof RazorpayError });
      return json({ ok: false, message: "We couldn't reach the payment provider. Try again in a moment." }, 502);
    }
  }
  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { businessName: true } });
  after(() => db.auditLog.create({ data: { action: "payment.order", entityType: "Booking", entityId: c.id, after: { orderId: payment.razorpayOrderId, amountPaise: c.totalPaise } } }).catch(() => {}));

  return json({
    ok: true,
    keyId: gateway().keyId,
    orderId: payment.razorpayOrderId,
    amount: c.totalPaise,
    currency: "INR",
    name: settings?.businessName ?? "Urban Nova Stays",
    description: `${c.unit.name}, ${formatDate(c.checkIn)} – ${formatDate(c.checkOut)}`,
    prefill: { name: c.guest.fullName, email: c.guest.email ?? "", contact: c.guest.phone ?? "" },
    timeoutSeconds: secondsLeft,
  });
}
