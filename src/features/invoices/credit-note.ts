import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { enqueue } from "@/features/jobs/queue";
import type { RefundComputation } from "@/features/payments/refund-policy";
import { financialYear } from "./snapshot";
import { creditNoteAmounts, creditNoteNumber, type CreditNoteSnapshot } from "./credit-note-math";
import type { InvoiceSnapshot } from "./snapshot";

type Tx = Prisma.TransactionClient;

/**
 * When a refund of taxable value is processed, issue a GST credit note
 * against the booking's invoice, in the same transaction, from its own
 * gapless series. Refunds of money that was never invoiced (late, duplicate
 * or out-of-date payments) and deposit returns don't get one. Idempotent.
 */
export async function issueCreditNote(tx: Tx, refundId: string, at = new Date()) {
  const r = await tx.refund.findUniqueOrThrow({
    where: { id: refundId },
    select: { id: true, amountPaise: true, reason: true, computation: true, creditNote: { select: { id: true } }, booking: { select: { code: true, invoice: true } } },
  });
  if (r.creditNote || !r.booking.invoice) return null;
  if (r.reason !== "GUEST_CANCELLATION" && r.reason !== "ADMIN_MANUAL") return null;

  const depositPart = r.reason === "GUEST_CANCELLATION" ? ((r.computation as Partial<RefundComputation> | null)?.depositPaise ?? 0) : 0;
  const inv = r.booking.invoice;
  const snap = inv.snapshot as unknown as InvoiceSnapshot;
  const amounts = creditNoteAmounts({ taxablePaise: snap.taxablePaise, taxPaise: snap.taxPaise }, r.amountPaise - depositPart);
  if (!amounts) return null;

  const fy = financialYear(at);
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "InvoiceCounter" ("financialYear", last) VALUES (${`CN/${fy}`}, 1)
    ON CONFLICT ("financialYear") DO UPDATE SET last = "InvoiceCounter".last + 1
    RETURNING last`;
  const prefix = (await tx.settings.findUnique({ where: { id: 1 }, select: { invoicePrefix: true } }))?.invoicePrefix ?? "UNS";
  const number = creditNoteNumber(prefix, fy, last);
  const snapshot: CreditNoteSnapshot = {
    number,
    financialYear: fy,
    issuedAt: at.toISOString(),
    invoiceNumber: inv.number,
    invoiceDate: inv.issuedAt.toISOString(),
    seller: snap.seller,
    buyer: snap.buyer,
    placeOfSupply: snap.placeOfSupply,
    stay: snap.stay,
    reason: r.reason === "GUEST_CANCELLATION" ? "Cancellation of the stay" : "Refund",
    ...amounts,
    halfRatePercent: snap.taxes[0]?.ratePercent ?? 0,
  };
  const cn = await tx.creditNote.create({
    data: { invoiceId: inv.id, refundId: r.id, number, financialYear: fy, sequence: last, issuedAt: at, snapshot: snapshot as unknown as Prisma.InputJsonValue },
    select: { id: true, number: true },
  });
  await enqueue(tx, "ISSUE_INVOICE", { creditNoteId: cn.id }, { dedupeKey: `credit-note:${cn.id}` });
  return cn;
}
