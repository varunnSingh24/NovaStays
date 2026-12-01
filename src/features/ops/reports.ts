import "server-only";
import type { CreditNoteSnapshot } from "@/features/invoices/credit-note-math";
import type { InvoiceSnapshot } from "@/features/invoices/snapshot";
import type { LineItem } from "@/features/pricing/quote";
import { addDays, nightsBetween, startOfMonth, todayIST, type ISODate } from "@/lib/dates";
import { db } from "@/lib/db";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: ISODate) => new Date(`${s}T00:00:00Z`);
/** Instant at the start of an India date. */
const istStart = (s: ISODate) => new Date(`${s}T00:00:00+05:30`);
const SOLD = ["CONFIRMED", "CHECKED_IN", "COMPLETED"] as const;

export function reportRange(from?: string, to?: string) {
  const today = todayIST();
  const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : startOfMonth(today);
  const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) && to > f ? to : addDays(startOfMonth(addDays(f, 32)), 0);
  return { from: f, to: t };
}

/** Nights of [a, b) that fall inside [from, to). */
function overlapNights(a: ISODate, b: ISODate, from: ISODate, to: ISODate) {
  const s = a > from ? a : from;
  const e = b < to ? b : to;
  return e > s ? nightsBetween(s, e) : 0;
}

/**
 * The numbers for a period [from, to) in India time:
 *  • Stays: nights sold in the period (a stay crossing the boundary counts only
 *    its nights inside), occupancy against published residences, average rate.
 *  • Money: payments received and refunds sent in the period (cash basis).
 *  • GST: invoices issued minus credit notes issued in the period (what you file).
 */
export async function report(from: ISODate, to: ISODate) {
  const days = nightsBetween(from, to);
  const [units, stays, payments, refunds, invoices, creditNotes] = await Promise.all([
    db.unit.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { id: true, name: true, status: true } }),
    db.booking.findMany({
      where: { status: { in: [...SOLD] }, checkIn: { lt: day(to) }, checkOut: { gt: day(from) } },
      select: { unitId: true, source: true, checkIn: true, checkOut: true, lineItems: true },
    }),
    db.payment.findMany({ where: { capturedAt: { gte: istStart(from), lt: istStart(to) }, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] } }, select: { amountPaise: true, provider: true } }),
    db.refund.findMany({ where: { status: "PROCESSED", processedAt: { gte: istStart(from), lt: istStart(to) } }, select: { amountPaise: true, reason: true } }),
    db.invoice.findMany({ where: { issuedAt: { gte: istStart(from), lt: istStart(to) } }, select: { snapshot: true } }),
    db.creditNote.findMany({ where: { issuedAt: { gte: istStart(from), lt: istStart(to) } }, select: { snapshot: true } }),
  ]);

  const published = units.filter((u) => u.status === "PUBLISHED");
  const perUnit = new Map(units.map((u) => [u.id, { name: u.name, nights: 0, roomRevenuePaise: 0 }]));
  const bySource = new Map<string, { stays: number; nights: number }>();
  let nightsSold = 0;
  let roomRevenuePaise = 0;
  for (const s of stays) {
    const ci = iso(s.checkIn);
    const co = iso(s.checkOut);
    const inside = overlapNights(ci, co, from, to);
    if (!inside) continue;
    const total = nightsBetween(ci, co);
    const lines = s.lineItems as unknown as LineItem[];
    const room = lines.filter((l) => l.kind === "NIGHTS" || l.kind === "DISCOUNT").reduce((a, l) => a + l.totalPaise, 0);
    const share = Math.round((room * inside) / total);
    nightsSold += inside;
    roomRevenuePaise += share;
    const u = perUnit.get(s.unitId);
    if (u) {
      u.nights += inside;
      u.roomRevenuePaise += share;
    }
    const src = bySource.get(s.source) ?? { stays: 0, nights: 0 };
    src.stays++;
    src.nights += inside;
    bySource.set(s.source, src);
  }
  const available = published.length * days;

  const inv = invoices.map((i) => i.snapshot as unknown as InvoiceSnapshot);
  const cns = creditNotes.map((c) => c.snapshot as unknown as CreditNoteSnapshot);
  const half = (kind: "CGST" | "SGST") => inv.reduce((a, i) => a + i.taxes.filter((t) => t.label.startsWith(kind)).reduce((b, t) => b + t.amountPaise, 0), 0);
  const gst = {
    invoices: inv.length,
    creditNotes: cns.length,
    taxablePaise: inv.reduce((a, i) => a + i.taxablePaise, 0) - cns.reduce((a, c) => a + c.taxablePaise, 0),
    cgstPaise: half("CGST") - cns.reduce((a, c) => a + c.cgstPaise, 0),
    sgstPaise: half("SGST") - cns.reduce((a, c) => a + c.sgstPaise, 0),
  };

  const receivedPaise = payments.reduce((a, p) => a + p.amountPaise, 0);
  const refundedPaise = refunds.reduce((a, r) => a + r.amountPaise, 0);
  return {
    from,
    to,
    days,
    nightsSold,
    availableNights: available,
    occupancy: available ? nightsSold / available : 0,
    adrPaise: nightsSold ? Math.round(roomRevenuePaise / nightsSold) : 0,
    roomRevenuePaise,
    receivedPaise,
    receivedOfflinePaise: payments.filter((p) => p.provider === "OFFLINE").reduce((a, p) => a + p.amountPaise, 0),
    refundedPaise,
    depositsReturnedPaise: refunds.filter((r) => r.reason === "DEPOSIT_RETURN").reduce((a, r) => a + r.amountPaise, 0),
    netPaise: receivedPaise - refundedPaise,
    gst,
    units: [...perUnit.entries()].map(([id, u]) => ({ id, ...u, occupancy: days ? u.nights / days : 0 })),
    sources: [...bySource.entries()].map(([source, v]) => ({ source, ...v })),
  };
}
export type Report = Awaited<ReturnType<typeof report>>;

/** RFC 4180 CSV, with a BOM so Excel opens ₹ and names correctly. */
export function toCsv(rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    // Formula injection guard: a cell starting with = + - @ is read as text.
    const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

const rupees = (p: number) => (p / 100).toFixed(2);

/** Every booking staying in the period, one row each. */
export async function bookingsCsv(from: ISODate, to: ISODate) {
  const rows = await db.booking.findMany({
    where: { checkIn: { lt: day(to) }, checkOut: { gt: day(from) }, NOT: { status: "EXPIRED", payments: { none: {} } } },
    orderBy: { checkIn: "asc" },
    select: {
      code: true, status: true, source: true, checkIn: true, checkOut: true, adults: true, children: true, subtotalPaise: true, taxPaise: true, depositPaise: true, totalPaise: true, createdAt: true,
      unit: { select: { name: true } },
      guest: { select: { fullName: true, email: true, phone: true, nationality: true } },
      coupon: { select: { code: true } },
      invoice: { select: { number: true } },
      refunds: { where: { status: "PROCESSED" }, select: { amountPaise: true } },
    },
  });
  return toCsv([
    ["Booking", "Status", "Source", "Residence", "Check-in", "Check-out", "Nights", "Adults", "Children", "Guest", "Email", "Phone", "Nationality", "Offer code", "Before GST (INR)", "GST (INR)", "Deposit (INR)", "Total (INR)", "Refunded (INR)", "Invoice", "Booked at"],
    ...rows.map((b) => [
      b.code, b.status, b.source, b.unit.name, iso(b.checkIn), iso(b.checkOut), nightsBetween(iso(b.checkIn), iso(b.checkOut)), b.adults, b.children,
      b.guest.fullName, b.guest.email, b.guest.phone, b.guest.nationality, b.coupon?.code ?? null,
      rupees(b.subtotalPaise), rupees(b.taxPaise), rupees(b.depositPaise), rupees(b.totalPaise), rupees(b.refunds.reduce((a, r) => a + r.amountPaise, 0)),
      b.invoice?.number ?? null, b.createdAt.toISOString(),
    ]),
  ]);
}

/** GST register: invoices and credit notes issued in the period, for your CA / GSTR-1. */
export async function gstCsv(from: ISODate, to: ISODate) {
  const [invoices, notes] = await Promise.all([
    db.invoice.findMany({ where: { issuedAt: { gte: istStart(from), lt: istStart(to) } }, orderBy: { sequence: "asc" }, select: { number: true, issuedAt: true, snapshot: true } }),
    db.creditNote.findMany({ where: { issuedAt: { gte: istStart(from), lt: istStart(to) } }, orderBy: { sequence: "asc" }, select: { number: true, issuedAt: true, snapshot: true } }),
  ]);
  const date = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return toCsv([
    ["Type", "Number", "Date", "Against invoice", "Buyer", "Buyer GSTIN", "Place of supply", "SAC", "Taxable value (INR)", "CGST (INR)", "SGST (INR)", "Total (INR)", "Booking"],
    ...invoices.map((i) => {
      const s = i.snapshot as unknown as InvoiceSnapshot;
      const tax = (k: string) => s.taxes.filter((t) => t.label.startsWith(k)).reduce((a, t) => a + t.amountPaise, 0);
      return ["Invoice", i.number, date(i.issuedAt), null, s.buyer.name, s.buyer.gstin, s.placeOfSupply, s.lines[0]?.sac ?? "996311", rupees(s.taxablePaise), rupees(tax("CGST")), rupees(tax("SGST")), rupees(s.totalPaise), s.stay.code];
    }),
    ...notes.map((c) => {
      const s = c.snapshot as unknown as CreditNoteSnapshot;
      return ["Credit note", c.number, date(c.issuedAt), s.invoiceNumber, s.buyer.name, s.buyer.gstin, s.placeOfSupply, "996311", rupees(-s.taxablePaise), rupees(-s.cgstPaise), rupees(-s.sgstPaise), rupees(-s.totalPaise), s.stay.code];
    }),
  ]);
}
