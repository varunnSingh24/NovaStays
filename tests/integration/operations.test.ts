/**
 * Phase 7 on a real database: phone bookings through the same guarantees as
 * online ones, admin cancellation with an agreed refund and its GST credit
 * note, offline refunds, iCal import (with a clash reported, not
 * overwritten) and export, and the period report.
 */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";
import { __setStorage } from "@/lib/storage";
import { MemoryStorage } from "@/lib/storage/memory";
import { seed } from "../../prisma/seed";

vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {}, revalidatePath: () => {} }));
const { createManualBooking, recordOfflinePayment } = await import("@/features/booking/manual");
const { cancelBooking } = await import("@/features/booking/cancel");
const { applyRefundStatus, processRefund } = await import("@/features/payments/refunds");
const { createHold } = await import("@/features/booking/hold");
const { ensureFeed, exportIcs, syncFeed } = await import("@/features/ops/ical");
const { parseIcs } = await import("@/features/ops/ical-format");
const { report, gstCsv } = await import("@/features/ops/reports");
const { creditNotePdf } = await import("@/features/invoices/file");

const admin = { id: "00000000-0000-4000-8000-000000000071", role: "OWNER" as const };
let server: Server;
let ics = "";
let port = 0;

beforeAll(async () => {
  __setStorage(new MemoryStorage());
  vi.spyOn(console, "info").mockImplementation(() => {});
  Object.assign(process.env, { EMAIL_PROVIDER: "console", MESSAGING_PROVIDER: "console" });
  await seed(db);
  await db.profile.upsert({ where: { id: admin.id }, update: {}, create: { id: admin.id, role: "OWNER", email: "owner-ops@urbannova.test" } });
  for (const t of [
    { id: "gst-upto-7500", name: "GST 5%", minTariffPaise: 0, maxTariffPaise: 750_000, rateBps: 500 },
    { id: "gst-above-7500", name: "GST 18%", minTariffPaise: 750_001, maxTariffPaise: null, rateBps: 1800 },
  ])
    await db.taxRule.upsert({ where: { id: t.id }, update: {}, create: { ...t, effectiveFrom: new Date("2025-09-22") } });
  server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/calendar" });
    res.end(ics);
  }).listen(0);
  port = (server.address() as { port: number }).port;
});
afterAll(async () => {
  server?.close();
  __setStorage(undefined);
  await db.$disconnect();
});

let n = 0;
async function residence() {
  const slug = `ops-${Date.now().toString(36)}-${n++}`;
  const policy = await db.cancellationPolicy.create({ data: { name: "Ops", summary: "Full refund up to 7 days before.", rules: [{ minHoursBeforeCheckIn: 168, refundPercent: 100 }, { minHoursBeforeCheckIn: 0, refundPercent: 0 }], refundsFees: true, isPreset: false } });
  const u = await db.unit.create({
    data: {
      slug, number: 800 + n, name: `Residence ${slug}`, type: "ONE_BHK", status: "PUBLISHED", maxGuests: 3, baseGuests: 2, beds: 1, bathrooms: 1, checkInTime: "14:00", cancellationPolicyId: policy.id,
      ratePlan: { create: { baseNightlyPaise: 900_000, cleaningFeePaise: 100_000, minNights: 2 } },
    },
  });
  return { slug, unitId: u.id };
}
const base = (unitId: string, from: string, nights = 3) => ({
  unitId, from, to: addDays(from, nights), adults: 2, children: 0, source: "PHONE" as const, fullName: "Ravi Menon", phone: "+919812300000", email: "", nationality: "IN",
  paid: "PAID" as const, method: "UPI", reference: "UTR123", notifyGuest: true,
});

describe("phone and walk-in bookings", () => {
  it("are confirmed at the residence's price with GST, invoiced when paid, and can't overlap anything", async () => {
    const r = await residence();
    const from = addDays(todayIST(), 40);
    const ok = await createManualBooking(base(r.unitId, from), admin);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const b = await db.booking.findUniqueOrThrow({ where: { id: ok.bookingId }, include: { invoice: true, payments: true, notifications: true } });
    expect(b).toMatchObject({ status: "CONFIRMED", source: "PHONE", createdById: admin.id });
    expect(b.totalPaise).toBe(3 * 900_000 + 100_000 + Math.round((3 * 900_000 + 100_000) * 0.18)); // 18% slab above ₹7,500
    expect(b.payments[0]).toMatchObject({ provider: "OFFLINE", status: "CAPTURED", razorpayOrderId: null, reference: "UTR123" });
    expect(b.invoice?.number).toMatch(/^UNS\/\d{4}-\d{2}\/\d{6}$/);
    expect(b.notifications.map((x) => x.template).sort()).toEqual(["arrival_reminder_48h", "booking_confirmed", "post_stay_thanks"]); // WhatsApp only, no owner alert

    expect(await createManualBooking(base(r.unitId, addDays(from, 2)), admin)).toMatchObject({ ok: false, field: "from" });
    const online = await createHold({ slug: r.slug, from: addDays(from, 1), to: addDays(from, 3), guests: 2, profileId: null });
    expect(online).toMatchObject({ ok: false, reason: "TAKEN" });
    expect(await createManualBooking({ ...base(r.unitId, addDays(from, 10), 1) }, admin)).toMatchObject({ ok: false });
    expect(await createManualBooking({ ...base(r.unitId, addDays(from, 10), 1), ignoreMinNights: true }, admin)).toMatchObject({ ok: true });
  });

  it("unpaid: no invoice until the payment is recorded", async () => {
    const r = await residence();
    const res = await createManualBooking({ ...base(r.unitId, addDays(todayIST(), 50)), paid: "UNPAID", agreedNightlyPaise: 500_000 }, admin);
    if (!res.ok) throw new Error(res.error);
    expect(await db.invoice.count({ where: { bookingId: res.bookingId } })).toBe(0);
    const b = await db.booking.findUniqueOrThrow({ where: { id: res.bookingId } });
    expect(b.taxPaise).toBe(Math.round((3 * 500_000 + 100_000) * 0.05)); // agreed ₹5,000/night: 5% slab
    expect((await recordOfflinePayment(res.bookingId, { method: "Cash" }, admin)).ok).toBe(true);
    expect((await recordOfflinePayment(res.bookingId, { method: "Cash" }, admin)).ok).toBe(false);
    expect(await db.invoice.count({ where: { bookingId: res.bookingId } })).toBe(1);
  });
});

describe("admin cancellation and credit notes", () => {
  it("an agreed partial refund of an offline payment: marked done by hand, with a credit note for its share", async () => {
    const r = await residence();
    const res = await createManualBooking(base(r.unitId, addDays(todayIST(), 3)), admin);
    if (!res.ok) throw new Error(res.error);
    // Inside 7 days the policy gives the stay back at 0%: the owner agrees half instead.
    const half = Math.floor(res.totalPaise / 2);
    const c = await cancelBooking(res.bookingId, { profileId: admin.id, role: "OWNER", reason: "Family emergency, agreed half" }, new Date(), { admin: true, refundPaise: half, notifyGuest: false });
    if (!c.ok) throw new Error(c.message);
    expect(c.computation.refundPaise).toBe(half);
    const refund = await db.refund.findFirstOrThrow({ where: { bookingId: res.bookingId } });
    await processRefund(refund.id); // offline: not sent to Razorpay
    expect(await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).toMatchObject({ status: "PENDING", error: expect.stringContaining("Paid offline") });
    await applyRefundStatus(refund.id, { id: null, status: "processed" });
    const cn = await db.creditNote.findUniqueOrThrow({ where: { refundId: refund.id } });
    expect(cn.number).toMatch(/^UNS\/CN\/\d{4}-\d{2}\/\d{6}$/);
    const s = cn.snapshot as { taxablePaise: number; cgstPaise: number; sgstPaise: number; totalPaise: number; invoiceNumber: string };
    expect(s.totalPaise).toBe(half);
    expect(s.taxablePaise + s.cgstPaise + s.sgstPaise).toBe(half);
    expect((await db.booking.findUniqueOrThrow({ where: { id: res.bookingId } })).status).toBe("REFUNDED");
    expect(await db.notification.count({ where: { bookingId: res.bookingId, template: "booking_cancelled" } })).toBe(0);
    expect((await creditNotePdf(cn.id))!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // Processing it again changes nothing.
    await applyRefundStatus(refund.id, { id: null, status: "processed" });
    expect(await db.creditNote.count({ where: { refundId: refund.id } })).toBe(1);
  });
});

describe("iCal", () => {
  it("imports another channel's stays as blocks, reports a clash instead of overwriting, and releases removed stays", async () => {
    const r = await residence();
    const from = addDays(todayIST(), 60);
    const mine = await createManualBooking(base(r.unitId, from, 2), admin);
    if (!mine.ok) throw new Error(mine.error);
    await ensureFeed(r.unitId);
    await db.iCalFeed.update({ where: { unitId: r.unitId }, data: { importUrl: `http://localhost:${port}/a.ics`, importLabel: "Airbnb" } });
    const ev = (uid: string, s: string, e: string) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${s.replace(/-/g, "")}\r\nDTEND;VALUE=DATE:${e.replace(/-/g, "")}\r\nSUMMARY:Reserved\r\nEND:VEVENT`;
    const cal = (...events: string[]) => `BEGIN:VCALENDAR\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
    ics = cal(ev("a1", addDays(from, 10), addDays(from, 13)), ev("clash", addDays(from, 1), addDays(from, 3)), ev("past", "2020-01-01", "2020-01-03"));

    const first = await syncFeed(r.unitId);
    expect(first).toMatchObject({ imported: 1, conflicts: [`${addDays(from, 1)} → ${addDays(from, 3)}`] });
    expect((await db.iCalFeed.findUniqueOrThrow({ where: { unitId: r.unitId } })).lastError).toContain("Airbnb has 1 stay overlapping");
    expect(await db.blockedDate.count({ where: { unitId: r.unitId, reason: "ICAL" } })).toBe(1);
    // Our booking is untouched, and the imported nights can't be booked here.
    expect((await db.booking.findUniqueOrThrow({ where: { id: mine.bookingId } })).status).toBe("CONFIRMED");
    expect(await createHold({ slug: r.slug, from: addDays(from, 10), to: addDays(from, 12), guests: 2, profileId: null })).toMatchObject({ ok: false, reason: "TAKEN" });

    // Moved on the other channel, then cancelled there.
    ics = cal(ev("a1", addDays(from, 11), addDays(from, 14)));
    await syncFeed(r.unitId);
    const moved = await db.blockedDate.findFirstOrThrow({ where: { unitId: r.unitId, externalUid: "a1" } });
    expect(moved.startDate.toISOString().slice(0, 10)).toBe(addDays(from, 11));
    ics = cal();
    expect((await syncFeed(r.unitId)).removed).toBe(1);
    expect(await db.blockedDate.count({ where: { unitId: r.unitId, reason: "ICAL" } })).toBe(0);
  });

  it("exports bookings and own blocks under a secret link, without guest details or echoing imports", async () => {
    const r = await residence();
    const from = addDays(todayIST(), 70);
    const b = await createManualBooking(base(r.unitId, from, 2), admin);
    if (!b.ok) throw new Error(b.error);
    await db.blockedDate.create({ data: { unitId: r.unitId, startDate: new Date(`${addDays(from, 5)}T00:00:00Z`), endDate: new Date(`${addDays(from, 7)}T00:00:00Z`), reason: "MAINTENANCE" } });
    await db.blockedDate.create({ data: { unitId: r.unitId, startDate: new Date(`${addDays(from, 9)}T00:00:00Z`), endDate: new Date(`${addDays(from, 10)}T00:00:00Z`), reason: "ICAL", externalUid: "x" } });
    const feed = await ensureFeed(r.unitId);
    const out = (await exportIcs(feed.exportToken))!;
    expect(out).not.toContain("Ravi");
    expect(parseIcs(out).map((e) => [e.start, e.summary])).toEqual([[from, "Reserved"], [addDays(from, 5), "Not available"]]);
    expect(await exportIcs("wrong-token-wrong-token")).toBeNull();
  });
});

describe("reports", () => {
  it("counts only the nights inside the period, and GST nets credit notes", async () => {
    const r = await residence();
    const start = addDays(todayIST(), 200);
    const res = await createManualBooking(base(r.unitId, addDays(start, -1), 3), admin); // 1 night before, 2 inside
    if (!res.ok) throw new Error(res.error);
    const rep = await report(start, addDays(start, 10));
    const unit = rep.units.find((u) => u.id === r.unitId)!;
    expect(unit.nights).toBe(2);
    expect(unit.roomRevenuePaise).toBe(2 * 900_000);
    const csv = await gstCsv(todayIST(), addDays(todayIST(), 1));
    expect(csv.split("\r\n")[0]).toContain("Taxable value (INR)");
    expect(csv).toMatch(/Credit note,UNS\/CN\//);
  });
});
