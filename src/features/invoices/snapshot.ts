/**
 * GST tax invoice for a stay. Pure parts: the financial year, the number
 * format and the frozen snapshot. Once issued, an invoice never changes
 * (corrections are a credit note, not an edit), so everything it shows is
 * copied in at issue time.
 *
 * Accommodation's place of supply is where the property is, so tax is always
 * CGST + SGST, never IGST. The refundable deposit is not a supply: it's shown
 * below the invoice as money held, not taxed or totalled.
 */
import type { LineItem } from "@/features/pricing/quote";

/** Indian financial year (April–March) of an instant, in India time: "2026-27". */
export function financialYear(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** UNS/2026-27/000123 */
export const invoiceNumber = (prefix: string, fy: string, sequence: number) => `${prefix}/${fy}/${String(sequence).padStart(6, "0")}`;

export type InvoiceParty = { name: string; address: string[]; gstin: string | null; email: string | null; phone: string | null; state: string | null; stateCode: string | null };

export type InvoiceSnapshot = {
  number: string;
  financialYear: string;
  issuedAt: string;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  placeOfSupply: string | null;
  stay: { code: string; unit: string; checkIn: string; checkOut: string; nights: number; guests: number };
  lines: { description: string; sac: string; qty: number; unitPaise: number; amountPaise: number }[];
  taxes: { label: string; ratePercent: number; amountPaise: number }[];
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number; // taxable + tax: the invoice value
  depositPaise: number; // held, refundable, not part of the invoice value
  paidPaise: number;
  paymentRef: string | null;
  /** Seller facts that weren't filled in when this was issued (shown as "—" on the PDF). */
  missing: string[];
};

export function buildSnapshot(input: {
  number: string;
  financialYear: string;
  issuedAt: Date;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  stay: InvoiceSnapshot["stay"];
  lines: LineItem[];
  sac: string;
  paidPaise: number;
  paymentRef: string | null;
}): InvoiceSnapshot {
  const supply = input.lines.filter((l) => l.kind === "NIGHTS" || l.kind === "EXTRA_GUESTS" || l.kind === "CLEANING" || l.kind === "DISCOUNT");
  const taxLines = input.lines.filter((l) => l.kind === "CGST" || l.kind === "SGST");
  const depositPaise = input.lines.filter((l) => l.kind === "DEPOSIT").reduce((s, l) => s + l.totalPaise, 0);
  const taxablePaise = supply.reduce((s, l) => s + l.totalPaise, 0);
  const taxPaise = taxLines.reduce((s, l) => s + l.totalPaise, 0);
  const missing = [
    !input.seller.gstin && "GSTIN",
    !input.seller.address.length && "Address",
    !input.seller.stateCode && "State code",
  ].filter(Boolean) as string[];
  return {
    number: input.number,
    financialYear: input.financialYear,
    issuedAt: input.issuedAt.toISOString(),
    seller: input.seller,
    buyer: input.buyer,
    placeOfSupply: input.seller.state ? `${input.seller.state}${input.seller.stateCode ? ` (${input.seller.stateCode})` : ""}` : null,
    stay: input.stay,
    lines: supply.map((l) => ({
      description: l.kind === "CLEANING" ? "Cleaning" : l.kind === "DISCOUNT" ? `Discount (${l.label})` : `Accommodation: ${l.label}`,
      sac: input.sac,
      qty: l.qty,
      unitPaise: l.unitPaise,
      amountPaise: l.totalPaise,
    })),
    taxes: taxLines.map((l) => ({ label: l.label, ratePercent: (l.rateBps ?? 0) / 100, amountPaise: l.totalPaise })),
    taxablePaise,
    taxPaise,
    totalPaise: taxablePaise + taxPaise,
    depositPaise,
    paidPaise: input.paidPaise,
    paymentRef: input.paymentRef,
    missing,
  };
}
