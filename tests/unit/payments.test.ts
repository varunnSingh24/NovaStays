/**
 * Phase 6 pure logic: refund maths (docs/PLAN.md §6.6), invoice financial
 * year and numbering, the invoice snapshot, Razorpay signatures, message
 * templates and the PDF text folding.
 */
import { describe, expect, it } from "vitest";
import { buildSnapshot, financialYear, invoiceNumber } from "@/features/invoices/snapshot";
import { inr, latin1 } from "@/features/invoices/pdf";
import { emailContent, whatsappParams, baseTemplate, GUEST_TEMPLATES, OWNER_TEMPLATES, type NotifyContext, type TemplateName } from "@/features/notifications/templates";
import { checkInInstant, components, describeRefund, refundFor } from "@/features/payments/refund-policy";
import { hmac, Razorpay } from "@/features/payments/razorpay";
import { quote, type RatesInput, type TaxSlab } from "@/features/pricing/quote";

const rates: RatesInput = { baseNightlyPaise: 600_000, weekendNightlyPaise: null, weekendNights: [5, 6], minNights: 1, maxNights: null, cleaningFeePaise: 100_000, extraGuestPaise: 150_000, depositPaise: 0, baseGuests: 2, maxGuests: 4, seasons: [] };
const taxes: TaxSlab[] = [
  { name: "GST 5%", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500, effectiveFrom: "2025-09-22", effectiveTo: null },
  { name: "GST 18%", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800, effectiveFrom: "2025-09-22", effectiveTo: null },
];

function lines(opts: { guests?: number; deposit?: number; coupon?: boolean; nightly?: number } = {}) {
  const q = quote({
    from: "2027-03-08", to: "2027-03-11", guests: opts.guests ?? 2,
    rates: { ...rates, baseNightlyPaise: opts.nightly ?? rates.baseNightlyPaise, depositPaise: opts.deposit ?? 0 },
    taxes,
    coupon: opts.coupon ? { code: "QUIET10", kind: "PERCENT", value: 1000, maxDiscountPaise: null, minNights: null, minSubtotalPaise: null } : null,
  });
  if (!q.ok) throw new Error(JSON.stringify(q));
  return q;
}

const policy = { rules: [{ minHoursBeforeCheckIn: 168, refundPercent: 100 }, { minHoursBeforeCheckIn: 48, refundPercent: 50 }, { minHoursBeforeCheckIn: 0, refundPercent: 0 }], refundsFees: true, checkInTime: "14:00" };
// Check-in opens 2027-03-08 14:00 IST = 08:30 UTC.
const at = (hoursBefore: number) => new Date(Date.parse("2027-03-08T08:30:00Z") - hoursBefore * 3_600_000);

describe("check-in instant", () => {
  it("is the check-in time in India, as UTC", () => {
    expect(checkInInstant("2027-03-08", "14:00").toISOString()).toBe("2027-03-08T08:30:00.000Z");
    expect(checkInInstant("2027-03-08", "00:15").toISOString()).toBe("2027-03-07T18:45:00.000Z");
  });
});

describe("refund components", () => {
  it("split the money charged exactly: stay + fees + deposit = total", () => {
    for (const o of [{}, { guests: 3 }, { deposit: 500_000 }, { coupon: true }, { nightly: 900_000 }, { nightly: 900_000, guests: 3, coupon: true, deposit: 250_000 }]) {
      const q = lines(o);
      const c = components(q.lines);
      expect(c.stayPaise + c.feesPaise + c.depositPaise).toBe(q.totalPaise);
    }
  });
  it("cleaning carries GST at the stay's highest slab", () => {
    expect(components(lines().lines).feesPaise).toBe(100_000 + 2 * 2_500); // 5%
    expect(components(lines({ nightly: 900_000 }).lines).feesPaise).toBe(100_000 + 2 * 9_000); // 18%
  });
  it("reads the rate from the label for bookings made before rates were stored", () => {
    const q = lines({ nightly: 900_000 });
    const old = q.lines.map(({ rateBps: _r, ...l }) => l);
    expect(components(old)).toEqual(components(q.lines));
  });
});

describe("refund amount (table)", () => {
  const q = lines({ guests: 3, deposit: 500_000 });
  const c = components(q.lines);
  const half = Math.floor(c.stayPaise / 2 + 0.5);
  const cases: [string, number, Partial<typeof policy>, number, number][] = [
    // label, hours before check-in, policy override, expected %, expected refund
    ["8 days out: everything", 192, {}, 100, q.totalPaise],
    ["exactly 7 days: still 100%", 168, {}, 100, q.totalPaise],
    ["a minute under 7 days: 50%", 167.98, {}, 50, half + c.feesPaise + c.depositPaise],
    ["exactly 48 h: 50%", 48, {}, 50, half + c.feesPaise + c.depositPaise],
    ["47 h: stay not refunded, fees and deposit are", 47, {}, 0, c.feesPaise + c.depositPaise],
    ["fees not refundable: deposit only", 47, { refundsFees: false }, 0, c.depositPaise],
    ["50% without fees", 100, { refundsFees: false }, 50, half + c.depositPaise],
    ["no rules at all: deposit only", 500, { rules: [] }, 0, c.feesPaise + c.depositPaise],
    ["after check-in time", -2, {}, 0, c.feesPaise + c.depositPaise],
  ];
  it.each(cases)("%s", (_label, hours, override, pct, refund) => {
    const r = refundFor({ lines: q.lines, checkIn: "2027-03-08", policy: { ...policy, ...override }, paidPaise: q.totalPaise, now: at(hours) });
    expect(r.percent).toBe(pct);
    expect(r.refundPaise).toBe(refund);
  });
  it("rules in any order; never more than was paid", () => {
    const shuffled = { ...policy, rules: [...policy.rules].reverse() };
    expect(refundFor({ lines: q.lines, checkIn: "2027-03-08", policy: shuffled, paidPaise: q.totalPaise, now: at(100) }).percent).toBe(50);
    expect(refundFor({ lines: q.lines, checkIn: "2027-03-08", policy, paidPaise: 1000, now: at(500) }).refundPaise).toBe(1000);
  });
  it("with an offer code, the percentage applies to what was actually paid for the stay", () => {
    const d = lines({ coupon: true });
    const r = refundFor({ lines: d.lines, checkIn: "2027-03-08", policy, paidPaise: d.totalPaise, now: at(500) });
    expect(r.refundPaise).toBe(d.totalPaise);
    expect(r.stayPaise).toBeLessThan(components(lines().lines).stayPaise);
  });
  it("explains itself in plain words", () => {
    const r = (h: number, o = {}) => describeRefund(refundFor({ lines: q.lines, checkIn: "2027-03-08", policy: { ...policy, ...o }, paidPaise: q.totalPaise, now: at(h) }));
    expect(r(200)).toBe("You get back the full stay and the cleaning fee, with GST, plus the deposit.");
    expect(r(100)).toBe("You get back 50% of the stay and the cleaning fee, with GST, plus the deposit.");
    expect(r(10, { refundsFees: false })).toBe("The deposit is refunded. The stay isn't, under this booking's cancellation policy.");
    const nodep = lines();
    expect(describeRefund(refundFor({ lines: nodep.lines, checkIn: "2027-03-08", policy: { ...policy, refundsFees: false }, paidPaise: nodep.totalPaise, now: at(10) }))).toBe("No refund under this booking's cancellation policy.");
  });
});

describe("invoices", () => {
  it("financial year runs April to March, in India time", () => {
    expect(financialYear(new Date("2026-04-01T00:00:00+05:30"))).toBe("2026-27");
    expect(financialYear(new Date("2026-03-31T23:59:00+05:30"))).toBe("2025-26");
    expect(financialYear(new Date("2026-03-31T19:00:00Z"))).toBe("2026-27"); // already 1 April in India
    expect(financialYear(new Date("2099-12-01T00:00:00Z"))).toBe("2099-00");
    expect(invoiceNumber("UNS", "2026-27", 123)).toBe("UNS/2026-27/000123");
  });
  it("snapshot: taxable value + GST = invoice total; the deposit is held, not invoiced; missing seller facts are listed", () => {
    const q = lines({ guests: 3, deposit: 500_000, coupon: true });
    const party = { name: "X", address: [], gstin: null, email: null, phone: null, state: null, stateCode: null };
    const s = buildSnapshot({ number: "UNS/2026-27/000001", financialYear: "2026-27", issuedAt: new Date(), seller: party, buyer: party, stay: { code: "UNS-ABCDEF", unit: "U", checkIn: "2027-03-08", checkOut: "2027-03-11", nights: 3, guests: 3 }, lines: q.lines, sac: "996311", paidPaise: q.totalPaise, paymentRef: "pay_1" });
    expect(s.taxablePaise).toBe(q.subtotalPaise);
    expect(s.taxPaise).toBe(q.taxPaise);
    expect(s.totalPaise + s.depositPaise).toBe(q.totalPaise);
    expect(s.lines.reduce((a, l) => a + l.amountPaise, 0)).toBe(s.taxablePaise);
    expect(s.taxes.map((t) => t.ratePercent)).toEqual([2.5, 2.5]);
    expect(s.missing).toEqual(["GSTIN", "Address", "State code"]);
  });
  it("PDF text is folded to what the built-in fonts can draw", () => {
    expect(latin1("3 nights × ₹6,000 – José’s stay…")).toBe("3 nights x Rs. 6,000 - José's stay...");
    expect(latin1("Ünïcödé ok · 中")).toBe("Ünïcödé ok · ?");
    expect(inr(1234567)).toBe("12,345.67");
    expect(inr(-5000)).toBe("-50.00");
  });
});

describe("Razorpay signatures", () => {
  const r = new Razorpay({ keyId: "rzp_test_x", keySecret: "secret", webhookSecret: "whsec", apiBase: "http://x" });
  it("checkout: HMAC of order_id|payment_id with the key secret", () => {
    const sig = hmac("order_1|pay_1", "secret");
    expect(r.verifyCheckoutSignature("order_1", "pay_1", sig)).toBe(true);
    expect(r.verifyCheckoutSignature("order_1", "pay_2", sig)).toBe(false);
    expect(r.verifyCheckoutSignature("order_1", "pay_1", sig.slice(0, 10))).toBe(false);
  });
  it("webhooks: HMAC of the raw body with the webhook secret", () => {
    const body = '{"event":"payment.captured"}';
    expect(r.verifyWebhookSignature(body, hmac(body, "whsec"))).toBe(true);
    expect(r.verifyWebhookSignature(body + " ", hmac(body, "whsec"))).toBe(false);
    expect(r.verifyWebhookSignature(body, hmac(body, "secret"))).toBe(false);
    expect(r.verifyWebhookSignature(body, null)).toBe(false);
  });
});

describe("message templates", () => {
  const q = lines();
  const ctx: NotifyContext = {
    siteUrl: "https://urbannova.test",
    business: { name: "Urban Nova Stays", email: null, phone: null, whatsapp: "+91 98000 00000" },
    booking: { code: "UNS-ABCDEF", unitName: "The Atelier", unitAddress: null, checkIn: "2027-03-08", checkOut: "2027-03-11", nights: 3, guests: 2, checkInTime: "14:00", checkOutTime: "11:00", totalPaise: q.totalPaise, lines: q.lines, policySummary: "Full refund up to 7 days before.", arrivalTime: "15:30", specialRequests: null },
    guest: { fullName: "Asha Rao", email: "asha@x.test", phone: "+919812345678" },
    extra: { refundPaise: 123_400, refundSummary: "You get back the full stay.", reason: "Declined" },
  };
  const all = [...GUEST_TEMPLATES, ...OWNER_TEMPLATES] as TemplateName[];
  it.each(all)("%s: has a subject, a heading, no exclamation marks, and only real contact details", (t) => {
    const e = emailContent(t, ctx);
    expect(e.subject.length).toBeGreaterThan(5);
    const words = [e.subject, e.preview, e.heading, ...e.paragraphs, ...e.details.flat()].join(" ");
    expect(words).not.toContain("!");
    expect(words).not.toMatch(/undefined|null|NaN/);
    const wa = whatsappParams(t, ctx);
    expect(wa.body.every((v) => v.length > 0 && !v.includes("\n"))).toBe(true);
  });
  it("confirmation names the times and links to the booking", () => {
    const e = emailContent("booking_confirmed", ctx);
    expect(e.paragraphs[0]).toContain("from 2 pm on");
    expect(e.cta?.href).toBe("https://urbannova.test/account/bookings/UNS-ABCDEF");
    expect(e.paragraphs.join(" ")).toContain("WhatsApp +91 98000 00000");
    expect(whatsappParams("booking_confirmed", ctx)).toEqual({ body: ["Asha", "The Atelier", expect.any(String), expect.any(String), "UNS-ABCDEF"], urlButtons: { 0: "UNS-ABCDEF" } });
  });
  it("a template stored with a key renders as its base template", () => expect(baseTemplate("refund_issued:rf_1")).toBe("refund_issued"));
});
