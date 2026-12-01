/**
 * Credit-note amounts, pure. The credited sum (refund less any deposit) is
 * split into taxable value and GST in the same proportion as the original
 * invoice, so a full refund reverses the invoice exactly and a partial one
 * reverses its share. GST splits equally into CGST and SGST; any odd paisa
 * goes to SGST so the parts always add up. ⚑ Confirm the method with your CA.
 */
import type { InvoiceSnapshot } from "./snapshot";

export type CreditNoteAmounts = { taxablePaise: number; cgstPaise: number; sgstPaise: number; totalPaise: number };

export type CreditNoteSnapshot = CreditNoteAmounts & {
  number: string;
  financialYear: string;
  issuedAt: string;
  invoiceNumber: string;
  invoiceDate: string;
  seller: InvoiceSnapshot["seller"];
  buyer: InvoiceSnapshot["buyer"];
  placeOfSupply: string | null;
  stay: InvoiceSnapshot["stay"];
  reason: string;
  halfRatePercent: number;
};

export function creditNoteAmounts(invoice: { taxablePaise: number; taxPaise: number }, creditedPaise: number): CreditNoteAmounts | null {
  const invoiceTotal = invoice.taxablePaise + invoice.taxPaise;
  const total = Math.min(creditedPaise, invoiceTotal);
  if (total <= 0 || invoiceTotal <= 0) return null;
  const taxablePaise = total === invoiceTotal ? invoice.taxablePaise : Math.round((total * invoice.taxablePaise) / invoiceTotal);
  const tax = total - taxablePaise;
  const cgstPaise = Math.floor(tax / 2);
  return { taxablePaise, cgstPaise, sgstPaise: tax - cgstPaise, totalPaise: total };
}

/** UNS/CN/2026-27/000001 */
export const creditNoteNumber = (prefix: string, fy: string, sequence: number) => `${prefix}/CN/${fy}/${String(sequence).padStart(6, "0")}`;
