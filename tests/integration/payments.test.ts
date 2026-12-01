/**
 * Payments on a real database against the local stand-in Razorpay
 * (e2e/local-stack/fake-razorpay.mjs, started here on its own port), through
 * the production client: confirm once however many times a payment is
 * reported, late payments, duplicates, gapless invoice numbers under
 * concurrency, webhook signatures and dedupe, cancellation refunds, the
 * outbox, and the invoice PDF.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";
import { __setStorage } from "@/lib/storage";
import { MemoryStorage } from "@/lib/storage/memory";
import { seed } from "../../prisma/seed";

vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
const { createHold } = await import("@/features/booking/hold");
const { Razorpay, hmac } = await import("@/features/payments/razorpay");
const { __setGateway } = await import("@/features/payments/gateway");
const { settlePayment } = await import("@/features/payments/settle");
const { handleRazorpayWebhook, reconcilePayments } = await import("@/features/payments/webhooks");
const { processRefund } = await import("@/features/payments/refunds");
const { cancelBooking } = await import("@/features/booking/cancel");
const { runBookingJobs } = await import("@/features/jobs/booking-jobs");
const { invoicePdf } = await import("@/features/invoices/file");

const PORT = 54390 + (process.pid % 7);
const API = `http://localhost:${PORT}`;
const KEY = { keyId: "rzp_test_integration", keySecret: "integration-key-secret-0123456789", webhookSecret: "integration-webhook-secret" };
const rzp = new Razorpay({ ...KEY, apiBase: API });
const storage = new MemoryStorage();
let fake: ChildProcess;

beforeAll(async () => {
  Object.assign(process.env, { EMAIL_PROVIDER: "console", MESSAGING_PROVIDER: "console", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" });
  fake = spawn(process.execPath, ["e2e/local-stack/fake-razorpay.mjs"], {
    env: { ...process.env, PORT: String(PORT), KEY_ID: KEY.keyId, KEY_SECRET: KEY.keySecret, WEBHOOK_SECRET: KEY.webhookSecret, WEBHOOK_URL: "http://localhost:9/none" },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${API}/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  // Webhooks are driven by the tests themselves (signed here), not pushed by the stand-in.
  await control({ webhooks: "off", refunds: "processed" });
  __setGateway(rzp);
  __setStorage(storage);
  vi.spyOn(console, "info").mockImplementation(() => {});

  for (const t of [
    { id: "gst-upto-7500", name: "GST 5%", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500 },
    { id: "gst-above-7500", name: "GST 18%", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800 },
  ])
    await db.taxRule.upsert({ where: { id: t.id }, update: {}, create: { ...t, effectiveFrom: new Date("2025-09-22") } });
  // The seed creates Settings as a real install has it ("Needs info" flags and all); only the alert addresses are set here.
  await seed(db);
  await db.settings.update({ where: { id: 1 }, data: { notifyEmails: ["owner@urbannova.test"], notifyWhatsapps: ["+919800000001"] } });
});
afterAll(async () => {
  await db.settings.update({ where: { id: 1 }, data: { notifyEmails: [], notifyWhatsapps: [] } });
  fake?.kill();
  __setGateway(undefined);
  __setStorage(undefined);
  await db.$disconnect();
});

const control = (c: object) => fetch(`${API}/_fake/control`, { method: "POST", body: JSON.stringify(c) });
async function pay(orderId: string, outcome: "success" | "fail" = "success") {
  const r = await (await fetch(`${API}/_fake/pay`, { method: "POST", body: JSON.stringify({ order_id: orderId, outcome }) })).json();
  return outcome === "success" ? (r as { razorpay_payment_id: string; razorpay_signature: string }) : (r as { error: { metadata: { payment_id: string } } });
}

let n = 0;
async function residence(opts: { couponCode?: string } = {}) {
  const slug = `p-${Date.now().toString(36)}-${n++}`;
  const policy = await db.cancellationPolicy.create({
    data: { name: "Test", summary: "Full refund up to 7 days before, half up to 2 days.", rules: [{ minHoursBeforeCheckIn: 168, refundPercent: 100 }, { minHoursBeforeCheckIn: 48, refundPercent: 50 }, { minHoursBeforeCheckIn: 0, refundPercent: 0 }], refundsFees: true, isPreset: false },
  });
  const u = await db.unit.create({
    data: {
      slug, number: 700 + n, name: `Residence ${slug}`, type: "ONE_BHK", status: "PUBLISHED", maxGuests: 3, baseGuests: 2, beds: 1, bathrooms: 1,
      checkInTime: "14:00", cancellationPolicyId: policy.id,
      ratePlan: { create: { baseNightlyPaise: 600_000, cleaningFeePaise: 100_000, minNights: 1 } },
    },
  });
  if (opts.couponCode) await db.coupon.create({ data: { code: opts.couponCode, kind: "PERCENT", value: 1000, unitIds: [] } });
  return { slug, unitId: u.id };
}

/** A hold with a complete, verified guest (as checkout leaves it), and an order for its total. */
async function heldWithOrder(slug: string, from: string, nights = 3) {
  const h = await createHold({ slug, from, to: addDays(from, nights), guests: 2, profileId: null });
  if (!h.ok) throw new Error(`hold failed: ${JSON.stringify(h)}`);
  const b = await db.booking.findUniqueOrThrow({ where: { id: h.id } });
  await db.guest.update({ where: { id: b.guestId }, data: { fullName: "Asha Rao", email: `asha-${h.code.toLowerCase()}@urbannova.test`, phone: "+919812345678", phoneVerifiedAt: new Date(), addressLine: "1 MG Road", city: "Bengaluru", state: "Karnataka", postalCode: "560001" } });
  const order = await rzp.createOrder({ amountPaise: b.totalPaise, receipt: h.code, notes: { bookingId: h.id } });
  await db.payment.create({ data: { bookingId: h.id, razorpayOrderId: order.id, amountPaise: order.amount } });
  return { id: h.id, code: h.code, total: b.totalPaise, orderId: order.id };
}

const far = (days: number) => addDays(todayIST(), days);

describe("confirming a payment", () => {
  it("confirms once, with invoice, messages and schedule, however often it's reported", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(40));
    const res = (await pay(h.orderId)) as { razorpay_payment_id: string; razorpay_signature: string };
    expect(rzp.verifyCheckoutSignature(h.orderId, res.razorpay_payment_id, res.razorpay_signature)).toBe(true);
    expect(rzp.verifyCheckoutSignature(h.orderId, res.razorpay_payment_id, "0".repeat(64))).toBe(false);

    const p = await rzp.fetchPayment(res.razorpay_payment_id);
    // Verify call, two webhooks and reconciliation all report the same payment, concurrently.
    const outcomes = await Promise.all([settlePayment(p), settlePayment(p), settlePayment(p), settlePayment(p)]);
    expect(outcomes.map((o) => o.outcome).sort()).toEqual(["already", "already", "already", "confirmed"]);

    const b = await db.booking.findUniqueOrThrow({ where: { id: h.id }, include: { invoice: true, payments: true, notifications: true } });
    expect(b.status).toBe("CONFIRMED");
    expect(b.confirmedAt).not.toBeNull();
    expect(b.holdExpiresAt).toBeNull();
    expect(b.payments[0]).toMatchObject({ status: "CAPTURED", razorpayPaymentId: p.id, method: "upi" });
    expect(b.invoice?.number).toMatch(/^UNS\/\d{4}-\d{2}\/\d{6}$/);
    expect(b.invoice?.snapshot).toMatchObject({ totalPaise: b.totalPaise - b.depositPaise, buyer: { name: "Asha Rao" }, stay: { code: h.code } });
    const sent = b.notifications.map((x) => `${x.template}/${x.channel}`).sort();
    expect(sent).toEqual([
      "arrival_reminder_48h/EMAIL", "arrival_reminder_48h/WHATSAPP",
      "booking_confirmed/EMAIL", "booking_confirmed/WHATSAPP",
      "owner_new_booking/EMAIL", "owner_new_booking/WHATSAPP",
      "post_stay_thanks/EMAIL", "post_stay_thanks/WHATSAPP",
    ]);
    // 48 hours before 2 pm IST on check-in day.
    const reminder = b.notifications.find((x) => x.template === "arrival_reminder_48h")!;
    expect(reminder.sendAfter.toISOString()).toBe(new Date(Date.parse(`${far(40)}T08:30:00Z`) - 48 * 3_600_000).toISOString());
  });

  it("records offer-code use only when paid", async () => {
    const code = `PAY${Date.now().toString(36).toUpperCase()}`;
    const r = await residence({ couponCode: code });
    const h = await heldWithOrder(r.slug, far(42));
    const coupon = await db.coupon.findUniqueOrThrow({ where: { code } });
    await db.booking.update({ where: { id: h.id }, data: { couponId: coupon.id } });
    expect(await db.couponRedemption.count({ where: { couponId: coupon.id } })).toBe(0);
    const res = (await pay(h.orderId)) as { razorpay_payment_id: string };
    await settlePayment(await rzp.fetchPayment(res.razorpay_payment_id));
    expect(await db.couponRedemption.count({ where: { couponId: coupon.id, bookingId: h.id } })).toBe(1);
  });

  it("a failed attempt alerts the owner once and leaves the hold payable", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(44));
    for (let i = 0; i < 2; i++) {
      const f = (await pay(h.orderId, "fail")) as { error: { metadata: { payment_id: string } } };
      expect((await settlePayment(await rzp.fetchPayment(f.error.metadata.payment_id))).outcome).toBe("failed");
    }
    expect(await db.notification.count({ where: { bookingId: h.id, template: "owner_payment_failed" } })).toBe(2); // email + WhatsApp, once
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("HELD");
    const ok = (await pay(h.orderId)) as { razorpay_payment_id: string };
    expect((await settlePayment(await rzp.fetchPayment(ok.razorpay_payment_id))).outcome).toBe("confirmed");
  });
});

describe("late and duplicate payments", () => {
  it("paid after the hold expired, dates still free: confirmed", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(46));
    await db.booking.update({ where: { id: h.id }, data: { status: "EXPIRED", holdExpiresAt: new Date(Date.now() - 60_000) } });
    const res = (await pay(h.orderId)) as { razorpay_payment_id: string };
    expect((await settlePayment(await rzp.fetchPayment(res.razorpay_payment_id))).outcome).toBe("late_confirmed");
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("CONFIRMED");
  });

  it("paid after the hold expired and someone else took the dates: full refund, nothing else changes", async () => {
    const r = await residence();
    const from = far(48);
    const late = await heldWithOrder(r.slug, from);
    await db.booking.update({ where: { id: late.id }, data: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    const other = await createHold({ slug: r.slug, from: addDays(from, 1), to: addDays(from, 2), guests: 2, profileId: null }); // releases the stale hold
    expect(other.ok).toBe(true);

    const invoicesBefore = await db.invoice.count();
    const res = (await pay(late.orderId)) as { razorpay_payment_id: string };
    const p = await rzp.fetchPayment(res.razorpay_payment_id);
    expect((await settlePayment(p)).outcome).toBe("late_refund");
    expect((await settlePayment(p)).outcome).toBe("already");

    const b = await db.booking.findUniqueOrThrow({ where: { id: late.id }, include: { refunds: true, notifications: true } });
    expect(b.status).toBe("EXPIRED");
    expect(b.refunds).toHaveLength(1);
    expect(b.refunds[0]).toMatchObject({ reason: "LATE_PAYMENT_CONFLICT", amountPaise: late.total, status: "PENDING" });
    expect(b.notifications.map((x) => x.template.split(":")[0])).toContain("payment_issue_late_refund");
    expect(await db.invoice.count()).toBe(invoicesBefore); // the savepoint rolled back everything confirming would have done

    await processRefund(b.refunds[0].id);
    const after = await db.refund.findUniqueOrThrow({ where: { id: b.refunds[0].id }, include: { payment: true } });
    expect(after.status).toBe("PROCESSED");
    expect(after.razorpayRefundId).toMatch(/^rfnd_/);
    expect(after.payment.status).toBe("REFUNDED");
    expect((await rzp.fetchPayment(p.id)).amount_refunded).toBe(late.total);
  });

  it("a second payment for a booking that's already paid is refunded in full", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(50));
    const second = await rzp.createOrder({ amountPaise: h.total, receipt: h.code, notes: {} });
    await db.payment.create({ data: { bookingId: h.id, razorpayOrderId: second.id, amountPaise: h.total } });
    const a = (await pay(h.orderId)) as { razorpay_payment_id: string };
    const b = (await pay(second.id)) as { razorpay_payment_id: string };
    expect((await settlePayment(await rzp.fetchPayment(a.razorpay_payment_id))).outcome).toBe("confirmed");
    expect((await settlePayment(await rzp.fetchPayment(b.razorpay_payment_id))).outcome).toBe("duplicate_refund");
    expect(await db.refund.count({ where: { bookingId: h.id, reason: "DUPLICATE_PAYMENT", amountPaise: h.total } })).toBe(1);
  });

  it("paying an old order after the price changed refunds it and keeps the hold", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(52));
    await db.booking.update({ where: { id: h.id }, data: { totalPaise: h.total - 50_000 } }); // e.g. an offer code applied after the order
    const res = (await pay(h.orderId)) as { razorpay_payment_id: string };
    expect((await settlePayment(await rzp.fetchPayment(res.razorpay_payment_id))).outcome).toBe("mismatch_refund");
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("HELD");
  });
});

describe("invoice numbers", () => {
  it("are gapless and unique when many bookings confirm at once", async () => {
    const r = await residence();
    const holds = [];
    for (let i = 0; i < 6; i++) holds.push(await heldWithOrder(r.slug, addDays(far(60), i * 3), 2));
    const payments = [];
    for (const h of holds) payments.push(await rzp.fetchPayment(((await pay(h.orderId)) as { razorpay_payment_id: string }).razorpay_payment_id));
    await Promise.all(payments.map((p) => settlePayment(p)));
    const inv = await db.invoice.findMany({ where: { bookingId: { in: holds.map((h) => h.id) } }, orderBy: { sequence: "asc" } });
    expect(inv).toHaveLength(6);
    const seq = inv.map((i) => i.sequence);
    expect(seq).toEqual(Array.from({ length: 6 }, (_, i) => seq[0] + i));
    const counter = await db.invoiceCounter.findUniqueOrThrow({ where: { financialYear: inv[0].financialYear } });
    expect(counter.last).toBeGreaterThanOrEqual(seq[5]);
  });
});

describe("webhooks", () => {
  const signed = (event: string, payload: object) => {
    const raw = JSON.stringify({ entity: "event", event, payload });
    return { raw, sig: hmac(raw, KEY.webhookSecret) };
  };

  it("rejects a bad signature and processes each event id once", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(70));
    const res = (await pay(h.orderId)) as { razorpay_payment_id: string };
    const p = await rzp.fetchPayment(res.razorpay_payment_id);
    const { raw, sig } = signed("payment.captured", { payment: { entity: p } });

    expect((await handleRazorpayWebhook(raw, "f".repeat(64), "evt_bad")).status).toBe(400);
    expect((await handleRazorpayWebhook(raw.replace(String(p.amount), "100"), sig, "evt_tampered")).status).toBe(400);
    expect(await db.webhookEvent.count({ where: { id: { in: ["evt_bad", "evt_tampered"] } } })).toBe(0);

    const id = `evt_${h.code}`;
    const first = await handleRazorpayWebhook(raw, sig, id);
    expect(first).toMatchObject({ status: 200, body: { outcome: "confirmed" } });
    expect(await handleRazorpayWebhook(raw, sig, id)).toMatchObject({ status: 200, body: { duplicate: true } });
    expect((await db.webhookEvent.findUniqueOrThrow({ where: { id } })).processedAt).not.toBeNull();
    // order.paid for the same payment arrives too: a different event, same money, no second confirmation.
    const op = signed("order.paid", { payment: { entity: p } });
    expect(await handleRazorpayWebhook(op.raw, op.sig, `${id}_op`)).toMatchObject({ status: 200, body: { outcome: "already" } });
  });

  it("reconciliation confirms a payment whose webhook never arrived", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(72));
    await pay(h.orderId);
    await db.payment.update({ where: { razorpayOrderId: h.orderId }, data: { createdAt: new Date(Date.now() - 5 * 60_000) } });
    const stats = await reconcilePayments();
    expect(stats.settled).toBeGreaterThanOrEqual(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("CONFIRMED");
  });
});

describe("cancellation", () => {
  async function confirmed(slug: string, from: string) {
    const h = await heldWithOrder(slug, from);
    await settlePayment(await rzp.fetchPayment(((await pay(h.orderId)) as { razorpay_payment_id: string }).razorpay_payment_id));
    return h;
  }

  it("refunds by the frozen policy, frees the dates at once, and settles to REFUNDED", async () => {
    const r = await residence();
    const from = far(30);
    const h = await confirmed(r.slug, from);
    const result = await cancelBooking(h.id, { profileId: null, reason: "Guest cancelled online" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.computation.percent).toBe(100);
    expect(result.computation.refundPaise).toBe(h.total); // > 7 days out, fees refunded: everything back
    expect((await cancelBooking(h.id, { profileId: null, reason: "again" })).ok).toBe(false); // only once

    // The dates are bookable again straight away.
    expect((await createHold({ slug: r.slug, from, to: addDays(from, 3), guests: 2, profileId: null })).ok).toBe(true);

    const rf = await db.refund.findFirstOrThrow({ where: { bookingId: h.id } });
    expect(rf).toMatchObject({ reason: "GUEST_CANCELLATION", idempotencyKey: `cancel:${h.id}`, amountPaise: h.total });
    await processRefund(rf.id);
    await processRefund(rf.id); // a retried job doesn't refund twice
    expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("REFUNDED");
    const p = await db.payment.findFirstOrThrow({ where: { bookingId: h.id } });
    expect((await rzp.paymentRefunds(p.razorpayPaymentId!)).length).toBe(1);
    const templates = (await db.notification.findMany({ where: { bookingId: h.id } })).map((x) => x.template.split(":")[0]);
    expect(templates).toEqual(expect.arrayContaining(["booking_cancelled", "owner_cancellation", "refund_issued"]));
  });

  it("inside the 50% window: half the stay with its GST, cleaning in full", async () => {
    const r = await residence();
    const h = await confirmed(r.slug, far(4)); // 3–4 days out: between 48 h and 7 days
    const result = await cancelBooking(h.id, { profileId: null, reason: "Guest cancelled online" });
    if (!result.ok) throw new Error(result.message);
    const c = result.computation;
    expect(c.percent).toBe(50);
    expect(c.stayPaise + c.feesPaise + c.depositPaise).toBe(h.total);
    expect(c.refundPaise).toBe(Math.floor(c.stayPaise / 2 + 0.5) + c.feesPaise + c.depositPaise);
  });

  it("a refund Razorpay can't make stays visible as FAILED", async () => {
    const r = await residence();
    const h = await confirmed(r.slug, far(80));
    await control({ refunds: "fail" });
    try {
      const res = await cancelBooking(h.id, { profileId: null, reason: "Guest cancelled online" });
      if (!res.ok) throw new Error(res.message);
      await processRefund(res.refundId!);
      expect(await db.refund.findUniqueOrThrow({ where: { id: res.refundId! } })).toMatchObject({ status: "FAILED", error: expect.stringContaining("could not be processed") });
      expect((await db.booking.findUniqueOrThrow({ where: { id: h.id } })).status).toBe("CANCELLED");
    } finally {
      await control({ refunds: "processed" });
    }
  });
});

describe("outbox and invoice file", () => {
  it("sends what's due, leaves scheduled messages for later, and renders the invoice PDF once", async () => {
    const r = await residence();
    const h = await heldWithOrder(r.slug, far(90));
    await settlePayment(await rzp.fetchPayment(((await pay(h.orderId)) as { razorpay_payment_id: string }).razorpay_payment_id));
    await runBookingJobs(20_000);
    const rows = await db.notification.findMany({ where: { bookingId: h.id } });
    for (const x of rows) {
      if (x.template === "arrival_reminder_48h" || x.template === "post_stay_thanks") expect(x.status).toBe("QUEUED");
      else expect([x.template, x.status]).toEqual([x.template, "SENT"]);
    }
    const inv = await db.invoice.findUniqueOrThrow({ where: { bookingId: h.id } });
    expect(inv.pdfKey).toMatch(/\.pdf$/);
    const file = await invoicePdf(h.id);
    expect(file!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(file!.fileName).toBe(`${inv.number.replace(/\//g, "-")}.pdf`);
  });
});
