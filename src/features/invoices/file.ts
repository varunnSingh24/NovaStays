import "server-only";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { CreditNoteSnapshot } from "./credit-note-math";
import { renderCreditNotePdf, renderInvoicePdf } from "./pdf";
import type { InvoiceSnapshot } from "./snapshot";

/** "UNS/2026-27/000123" → "UNS-2026-27-000123.pdf" */
export const invoiceFileName = (number: string) => `${number.replace(/\//g, "-")}.pdf`;

/**
 * The invoice PDF for a booking: rendered once from the frozen snapshot,
 * stored in the private `invoices` bucket, then served from there. The
 * ISSUE_INVOICE job renders it right after confirmation; this also renders
 * on demand if the job hasn't run yet.
 */
export async function invoicePdf(bookingId: string): Promise<{ number: string; fileName: string; bytes: Buffer } | null> {
  const inv = await db.invoice.findUnique({ where: { bookingId } });
  if (!inv) return null;
  const s = storage();
  if (inv.pdfKey) {
    try {
      return { number: inv.number, fileName: invoiceFileName(inv.number), bytes: await s.get("invoices", inv.pdfKey) };
    } catch {
      // Missing object: render it again below.
    }
  }
  const bytes = Buffer.from(await renderInvoicePdf(inv.snapshot as unknown as InvoiceSnapshot));
  const key = `${inv.financialYear}/${invoiceFileName(inv.number)}`;
  await s.put("invoices", key, bytes, { contentType: "application/pdf" }).catch(async (e) => {
    // Already uploaded by a concurrent render: same snapshot, same bytes.
    if (!(await s.stat("invoices", key))) throw e;
  });
  await db.invoice.update({ where: { id: inv.id }, data: { pdfKey: key } });
  return { number: inv.number, fileName: invoiceFileName(inv.number), bytes };
}

/** A credit note's PDF, rendered once and kept next to the invoices. */
export async function creditNotePdf(creditNoteId: string): Promise<{ number: string; fileName: string; bytes: Buffer } | null> {
  const cn = await db.creditNote.findUnique({ where: { id: creditNoteId } });
  if (!cn) return null;
  const s = storage();
  if (cn.pdfKey) {
    try {
      return { number: cn.number, fileName: invoiceFileName(cn.number), bytes: await s.get("invoices", cn.pdfKey) };
    } catch {
      // render again
    }
  }
  const bytes = Buffer.from(await renderCreditNotePdf(cn.snapshot as unknown as CreditNoteSnapshot));
  const key = `${cn.financialYear}/${invoiceFileName(cn.number)}`;
  await s.put("invoices", key, bytes, { contentType: "application/pdf" });
  await db.creditNote.update({ where: { id: cn.id }, data: { pdfKey: key } });
  return { number: cn.number, fileName: invoiceFileName(cn.number), bytes };
}
