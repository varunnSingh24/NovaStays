import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { theme } from "@/styles/theme.generated";
import type { InvoiceSnapshot } from "./snapshot";

/**
 * Invoice PDF (A4) from a frozen snapshot, with pdf-lib's built-in fonts (no
 * font files to ship). Those fonts only cover Latin-1, so text is folded to
 * it: accents are kept where Latin-1 has them, "₹" becomes "Rs.", and amounts
 * are printed in a column headed INR.
 */
const hex = (h: string) => rgb(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]));
const ink = hex(theme.colours.text);
const stone = hex(theme.colours.muted);
const line = hex(theme.colours.textLine);
const A4 = { w: 595.28, h: 841.89 };
const M = 48;

export function latin1(s: string) {
  return s
    .replace(/₹\s?/g, "Rs. ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, (ch) => ch.normalize("NFKD").replace(/[^\x20-\x7e]/g, "") || "?");
}

export const inr = (paise: number) =>
  `${paise < 0 ? "-" : ""}${(Math.abs(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const longDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export async function renderInvoicePdf(inv: InvoiceSnapshot): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Tax invoice ${inv.number}`);
  doc.setAuthor(latin1(inv.seller.name));
  doc.setCreationDate(new Date(inv.issuedAt));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M;

  const text = (p: PDFPage, s: string, x: number, yy: number, o: { font?: PDFFont; size?: number; color?: typeof ink; align?: "left" | "right" } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 9;
    const str = latin1(s);
    const dx = o.align === "right" ? font.widthOfTextAtSize(str, size) : 0;
    p.drawText(str, { x: x - dx, y: yy, size, font, color: o.color ?? ink });
  };
  const rule = (yy: number) => page.drawLine({ start: { x: M, y: yy }, end: { x: A4.w - M, y: yy }, thickness: 0.5, color: line });

  // Header
  text(page, inv.seller.name, M, y - 14, { font: serif, size: 20 });
  text(page, "TAX INVOICE", A4.w - M, y - 6, { font: bold, size: 9, color: stone, align: "right" });
  text(page, inv.number, A4.w - M, y - 20, { font: bold, size: 11, align: "right" });
  text(page, `Date ${longDate(inv.issuedAt)}`, A4.w - M, y - 33, { size: 9, color: stone, align: "right" });
  y -= 56;
  rule(y);
  y -= 18;

  // Parties
  const col2 = A4.w / 2 + 8;
  const party = (title: string, p: InvoiceSnapshot["seller"], x: number, top: number) => {
    let yy = top;
    text(page, title, x, yy, { font: bold, size: 8, color: stone });
    yy -= 14;
    text(page, p.name, x, yy, { font: bold, size: 10 });
    for (const l of p.address) text(page, l, x, (yy -= 12), { size: 9 });
    if (title === "FROM") text(page, `GSTIN ${p.gstin ?? "-"}`, x, (yy -= 14), { size: 9 });
    if (p.email) text(page, p.email, x, (yy -= 12), { size: 9, color: stone });
    if (p.phone) text(page, p.phone, x, (yy -= 12), { size: 9, color: stone });
    return yy;
  };
  const yA = party("FROM", inv.seller, M, y);
  const yB = party("BILLED TO", inv.buyer, col2, y);
  y = Math.min(yA, yB) - 20;

  // Stay
  text(page, "STAY", M, y, { font: bold, size: 8, color: stone });
  text(page, "PLACE OF SUPPLY", col2, y, { font: bold, size: 8, color: stone });
  y -= 14;
  text(page, `${inv.stay.unit} · booking ${inv.stay.code}`, M, y, { size: 9 });
  text(page, inv.placeOfSupply ?? "-", col2, y, { size: 9 });
  y -= 12;
  text(page, `${longDate(inv.stay.checkIn)} to ${longDate(inv.stay.checkOut)} · ${inv.stay.nights} night${inv.stay.nights === 1 ? "" : "s"} · ${inv.stay.guests} guest${inv.stay.guests === 1 ? "" : "s"}`, M, y, { size: 9 });
  y -= 26;

  // Lines
  const cols = { sac: 330, qty: 385, rate: 460, amt: A4.w - M };
  text(page, "DESCRIPTION", M, y, { font: bold, size: 8, color: stone });
  text(page, "SAC", cols.sac, y, { font: bold, size: 8, color: stone });
  text(page, "QTY", cols.qty, y, { font: bold, size: 8, color: stone, align: "right" });
  text(page, "RATE", cols.rate, y, { font: bold, size: 8, color: stone, align: "right" });
  text(page, "AMOUNT (INR)", cols.amt, y, { font: bold, size: 8, color: stone, align: "right" });
  y -= 8;
  rule(y);
  for (const l of inv.lines) {
    y -= 16;
    text(page, l.description.length > 62 ? `${l.description.slice(0, 60)}…` : l.description, M, y);
    text(page, l.sac, cols.sac, y);
    text(page, String(l.qty), cols.qty, y, { align: "right" });
    text(page, inr(l.unitPaise), cols.rate, y, { align: "right" });
    text(page, inr(l.amountPaise), cols.amt, y, { align: "right" });
  }
  y -= 10;
  rule(y);

  const total = (label: string, v: string, o: { strong?: boolean; muted?: boolean } = {}) => {
    y -= 16;
    text(page, label, cols.rate, y, { align: "right", font: o.strong ? bold : regular, color: o.muted ? stone : ink, size: o.strong ? 10 : 9 });
    text(page, v, cols.amt, y, { align: "right", font: o.strong ? bold : regular, color: o.muted ? stone : ink, size: o.strong ? 10 : 9 });
  };
  total("Taxable value", inr(inv.taxablePaise));
  for (const t of inv.taxes) total(t.label, inr(t.amountPaise));
  total("Invoice total", inr(inv.totalPaise), { strong: true });
  if (inv.depositPaise) total("Refundable deposit held (not taxable)", inr(inv.depositPaise), { muted: true });
  total(`Paid${inv.paymentRef ? ` (${inv.paymentRef})` : ""}`, inr(inv.paidPaise), { muted: true });

  // Footer
  const notes = [
    "Tax is CGST + SGST: the place of supply for accommodation is the property's location.",
    ...(inv.missing.length ? [`Not on record when issued: ${inv.missing.join(", ")}.`] : []),
    "Computer-generated invoice; no signature required.",
  ];
  let fy = M + notes.length * 12;
  page.drawLine({ start: { x: M, y: fy + 10 }, end: { x: A4.w - M, y: fy + 10 }, thickness: 0.5, color: line });
  for (const n of notes) text(page, n, M, (fy -= 12), { size: 8, color: stone });

  return doc.save();
}

/** Credit note PDF: same layout family as the invoice, referencing it. */
export async function renderCreditNotePdf(cn: import("./credit-note-math").CreditNoteSnapshot): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Credit note ${cn.number}`);
  doc.setAuthor(latin1(cn.seller.name));
  doc.setCreationDate(new Date(cn.issuedAt));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([A4.w, A4.h]);
  const text = (s: string, x: number, y: number, o: { font?: PDFFont; size?: number; color?: typeof ink; align?: "left" | "right" } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 9;
    const str = latin1(s);
    page.drawText(str, { x: x - (o.align === "right" ? font.widthOfTextAtSize(str, size) : 0), y, size, font, color: o.color ?? ink });
  };
  const rule = (y: number) => page.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 0.5, color: line });
  let y = A4.h - M;
  text(cn.seller.name, M, y - 14, { font: serif, size: 20 });
  text("CREDIT NOTE", A4.w - M, y - 6, { font: bold, size: 9, color: stone, align: "right" });
  text(cn.number, A4.w - M, y - 20, { font: bold, size: 11, align: "right" });
  text(`Date ${longDate(cn.issuedAt)}`, A4.w - M, y - 33, { color: stone, align: "right" });
  y -= 56;
  rule(y);
  y -= 18;
  const col2 = A4.w / 2 + 8;
  text("FROM", M, y, { font: bold, size: 8, color: stone });
  text("ISSUED TO", col2, y, { font: bold, size: 8, color: stone });
  y -= 14;
  text(cn.seller.name, M, y, { font: bold, size: 10 });
  text(cn.buyer.name, col2, y, { font: bold, size: 10 });
  y -= 12;
  text(`GSTIN ${cn.seller.gstin ?? "-"}`, M, y);
  if (cn.buyer.address[0]) text(cn.buyer.address[0], col2, y);
  y -= 26;
  text("AGAINST INVOICE", M, y, { font: bold, size: 8, color: stone });
  text("REASON", col2, y, { font: bold, size: 8, color: stone });
  y -= 14;
  text(`${cn.invoiceNumber} of ${longDate(cn.invoiceDate)}`, M, y);
  text(cn.reason, col2, y);
  y -= 12;
  text(`${cn.stay.unit} · booking ${cn.stay.code} · ${longDate(cn.stay.checkIn)} to ${longDate(cn.stay.checkOut)}`, M, y);
  y -= 30;
  rule(y);
  const row = (label: string, v: string, strong = false) => {
    y -= 16;
    text(label, 460, y, { align: "right", font: strong ? bold : regular, size: strong ? 10 : 9 });
    text(v, A4.w - M, y, { align: "right", font: strong ? bold : regular, size: strong ? 10 : 9 });
  };
  row("Taxable value reduced", inr(cn.taxablePaise));
  row(`CGST ${cn.halfRatePercent}%`, inr(cn.cgstPaise));
  row(`SGST ${cn.halfRatePercent}%`, inr(cn.sgstPaise));
  row("Credit note total (INR)", inr(cn.totalPaise), true);
  page.drawLine({ start: { x: M, y: M + 34 }, end: { x: A4.w - M, y: M + 34 }, thickness: 0.5, color: line });
  text("Issued under section 34 of the CGST Act against the invoice above. Computer-generated; no signature required.", M, M + 20, { size: 8, color: stone });
  return doc.save();
}
