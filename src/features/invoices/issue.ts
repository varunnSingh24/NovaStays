import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LineItem } from "@/features/pricing/quote";
import { nightsBetween } from "@/lib/dates";
import { buildSnapshot, financialYear, invoiceNumber, type InvoiceParty } from "./snapshot";

type Tx = Prisma.TransactionClient;

const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en-IN"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

/**
 * Issue the booking's invoice inside the confirming transaction. The number
 * comes from a per-financial-year counter row that this transaction locks
 * and increments, so numbers are gapless: if the confirmation rolls back,
 * so does the increment. Idempotent: a booking has at most one invoice.
 */
export async function issueInvoice(tx: Tx, bookingId: string, opts: { at?: Date; paidPaise: number; paymentRef: string | null }) {
  const existing = await tx.invoice.findUnique({ where: { bookingId }, select: { id: true, number: true } });
  if (existing) return existing;

  const at = opts.at ?? new Date();
  const fy = financialYear(at);
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "InvoiceCounter" ("financialYear", last) VALUES (${fy}, 1)
    ON CONFLICT ("financialYear") DO UPDATE SET last = "InvoiceCounter".last + 1
    RETURNING last`;

  const [b, s, rule] = await Promise.all([
    tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { unit: { select: { name: true } }, guest: true } }),
    tx.settings.findUnique({ where: { id: 1 } }),
    tx.taxRule.findFirst({ orderBy: { effectiveFrom: "desc" }, select: { sacCode: true } }),
  ]);
  const ph = new Set(s?.placeholderFields ?? []);
  const known = <T,>(field: string, v: T | null | undefined) => (v != null && v !== "" && !ph.has(field) ? v : null);
  const seller: InvoiceParty = {
    name: known("legalName", s?.legalName) ?? s?.businessName ?? "Urban Nova Stays",
    // Placeholder keys are per form group: "address" covers street, PIN, state and state code.
    address: [known("address", s?.addressLine), [known("city", s?.city), known("address", s?.postalCode)].filter(Boolean).join(" "), known("address", s?.state)].filter((x): x is string => Boolean(x)),
    gstin: known("gstin", s?.gstin),
    email: known("email", s?.email),
    phone: known("phone", s?.phone),
    state: known("address", s?.state),
    stateCode: known("address", s?.stateCode),
  };
  const g = b.guest;
  const buyer: InvoiceParty = {
    name: g.fullName,
    address: [g.addressLine, [g.city, g.postalCode].filter(Boolean).join(" "), [g.state, countryName(g.country)].filter(Boolean).join(", ")].filter((x): x is string => Boolean(x)),
    gstin: null,
    email: g.email,
    phone: g.phone,
    state: g.state,
    stateCode: null,
  };
  const checkIn = b.checkIn.toISOString().slice(0, 10);
  const checkOut = b.checkOut.toISOString().slice(0, 10);
  const number = invoiceNumber(s?.invoicePrefix ?? "UNS", fy, last);
  const snapshot = buildSnapshot({
    number,
    financialYear: fy,
    issuedAt: at,
    seller,
    buyer,
    stay: { code: b.code, unit: b.unit.name, checkIn, checkOut, nights: nightsBetween(checkIn, checkOut), guests: b.adults + b.children },
    lines: b.lineItems as unknown as LineItem[],
    sac: rule?.sacCode ?? "996311",
    paidPaise: opts.paidPaise,
    paymentRef: opts.paymentRef,
  });
  return tx.invoice.create({
    data: { bookingId, number, financialYear: fy, sequence: last, issuedAt: at, snapshot: snapshot as unknown as Prisma.InputJsonValue },
    select: { id: true, number: true },
  });
}
