/**
 * Every message the site sends, by email and WhatsApp (docs/PLAN.md §8).
 * Pure: a context in, the words out. The same context drives the React Email
 * layout and the WhatsApp template parameters, so the two never disagree.
 *
 * WhatsApp templates must be created in WhatsApp Manager with exactly these
 * names and body variables, in this order (README → "WhatsApp templates").
 */
import type { LineItem } from "@/features/pricing/quote";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";

export type TemplateName =
  | "booking_confirmed"
  | "arrival_reminder_48h"
  | "post_stay_thanks"
  | "booking_cancelled"
  | "refund_issued"
  | "payment_issue_late_refund"
  | "owner_new_booking"
  | "owner_cancellation"
  | "owner_payment_failed";

export const GUEST_TEMPLATES: TemplateName[] = ["booking_confirmed", "arrival_reminder_48h", "post_stay_thanks", "booking_cancelled", "refund_issued", "payment_issue_late_refund"];
export const OWNER_TEMPLATES: TemplateName[] = ["owner_new_booking", "owner_cancellation", "owner_payment_failed"];

/** "refund_issued:rf_123" → "refund_issued". A suffix lets the same template go out once per refund. */
export const baseTemplate = (stored: string) => stored.split(":")[0] as TemplateName;

export type NotifyContext = {
  siteUrl: string;
  business: { name: string; email: string | null; phone: string | null; whatsapp: string | null };
  booking: {
    code: string;
    unitName: string;
    unitAddress: string | null;
    checkIn: string;
    checkOut: string;
    nights: number;
    guests: number;
    checkInTime: string;
    checkOutTime: string;
    totalPaise: number;
    lines: LineItem[];
    policySummary: string | null;
    arrivalTime: string | null;
    specialRequests: string | null;
  };
  guest: { fullName: string; email: string | null; phone: string | null };
  /** Per-message facts: refund amount and how it was worked out, a payment failure reason. */
  extra: { refundPaise?: number; refundSummary?: string; reason?: string };
};

export type EmailContent = {
  subject: string;
  preview: string;
  heading: string;
  paragraphs: string[];
  details: [string, string][];
  lines?: LineItem[];
  totalPaise?: number;
  cta?: { label: string; href: string };
};

/** "14:00" → "2 pm" */
export function clock(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
const firstName = (full: string) => full.trim().split(/\s+/)[0] || "there";
const dates = (b: NotifyContext["booking"]) => `${formatDate(b.checkIn, "long")} – ${formatDate(b.checkOut, "long")}`;
const stayLine = (b: NotifyContext["booking"]) => `${b.nights} night${b.nights === 1 ? "" : "s"} · ${b.guests} guest${b.guests === 1 ? "" : "s"}`;

function contactLine(c: NotifyContext) {
  const ways = [c.business.whatsapp && `WhatsApp ${c.business.whatsapp}`, c.business.phone && `call ${c.business.phone}`, c.business.email && `write to ${c.business.email}`].filter(Boolean);
  return ways.length ? `Questions before you arrive: ${ways.join(", ")}.` : "Questions before you arrive: reply to this email.";
}

export function emailContent(template: TemplateName, c: NotifyContext): EmailContent {
  const b = c.booking;
  const manage = { label: "View your booking", href: `${c.siteUrl}/account/bookings/${b.code}` };
  const core: [string, string][] = [
    ["Booking", b.code],
    ["Residence", b.unitName],
    ["Dates", dates(b)],
    ["Stay", stayLine(b)],
  ];
  const refund = formatINR(c.extra.refundPaise ?? 0);

  switch (template) {
    case "booking_confirmed":
      return {
        subject: `Confirmed: ${b.unitName}, ${formatDate(b.checkIn, "long")}`,
        preview: `Booking ${b.code} is confirmed.`,
        heading: `${firstName(c.guest.fullName)}, your stay is confirmed.`,
        paragraphs: [
          `${b.unitName} is yours from ${clock(b.checkInTime)} on ${formatDate(b.checkIn, "weekday-long")} until ${clock(b.checkOutTime)} on ${formatDate(b.checkOut, "weekday-long")}.`,
          "Your GST invoice is in your account, with the booking.",
          ...(b.policySummary ? [`Cancellation: ${b.policySummary}`] : []),
          contactLine(c),
        ],
        details: [...core, ["Check-in", `From ${clock(b.checkInTime)}`], ["Check-out", `By ${clock(b.checkOutTime)}`], ...(b.unitAddress ? [["Address", b.unitAddress] as [string, string]] : [])],
        lines: b.lines,
        totalPaise: b.totalPaise,
        cta: manage,
      };
    case "arrival_reminder_48h":
      return {
        subject: `${b.unitName}: see you on ${formatDate(b.checkIn, "weekday-long")}`,
        preview: `Check-in from ${clock(b.checkInTime)}.`,
        heading: `Two days to go, ${firstName(c.guest.fullName)}.`,
        paragraphs: [
          `${b.unitName} will be ready from ${clock(b.checkInTime)} on ${formatDate(b.checkIn, "weekday-long")}.`,
          b.arrivalTime ? `You told us you'd arrive around ${clock(b.arrivalTime)}. If that changes, let us know.` : "If you know roughly when you'll arrive, let us know.",
          contactLine(c),
        ],
        details: [...core, ...(b.unitAddress ? [["Address", b.unitAddress] as [string, string]] : [])],
        cta: manage,
      };
    case "post_stay_thanks":
      return {
        subject: `Thank you for staying at ${b.unitName}`,
        preview: "We hope it was a good stay.",
        heading: `Thank you, ${firstName(c.guest.fullName)}.`,
        paragraphs: [`We hope ${b.unitName} was a good place to be. If anything could have been better, reply and tell us; it goes straight to the people who look after it.`],
        details: core,
        cta: { label: "Stay again", href: `${c.siteUrl}/stay` },
      };
    case "booking_cancelled":
      return {
        subject: `Cancelled: booking ${b.code}`,
        preview: c.extra.refundPaise ? `${refund} is on its way back to you.` : "Your booking is cancelled.",
        heading: "Your booking is cancelled.",
        paragraphs: [
          `We've cancelled ${b.unitName} for ${dates(b)}.`,
          c.extra.refundPaise
            ? `${refund} is being refunded to the account you paid from. ${c.extra.refundSummary ?? ""} Banks usually take 5–7 working days to show it.`.replace("  ", " ")
            : (c.extra.refundSummary ?? "There's no refund under this booking's cancellation policy."),
        ],
        details: [...core, ["Refund", refund]],
        cta: manage,
      };
    case "refund_issued":
      return {
        subject: `Refund sent: ${refund} for ${b.code}`,
        preview: `${refund} has been refunded.`,
        heading: `${refund} is on its way back.`,
        paragraphs: ["The refund has left us and is with your bank. Banks usually take 5–7 working days to show it on your statement."],
        details: [["Booking", b.code], ["Refund", refund]],
        cta: manage,
      };
    case "payment_issue_late_refund":
      return {
        subject: `Your payment for ${b.code} has been refunded`,
        preview: `${refund} refunded in full.`,
        heading: "Your payment arrived after the dates were taken.",
        paragraphs: [
          `Your payment for ${b.unitName}, ${dates(b)}, reached us after your 15-minute hold had ended, and in the meantime someone else booked those dates. We're sorry.`,
          `We've refunded the full ${refund} to the account you paid from. Banks usually take 5–7 working days to show it.`,
          "Other dates, or another residence, may still suit you.",
        ],
        details: [["Booking", b.code], ["Refund", refund]],
        cta: { label: "See other dates", href: `${c.siteUrl}/stay` },
      };
    case "owner_new_booking":
      return {
        subject: `New booking ${b.code}: ${b.unitName}, ${formatDate(b.checkIn)}`,
        preview: `${c.guest.fullName}, ${formatINR(b.totalPaise)}`,
        heading: `New booking: ${b.unitName}`,
        paragraphs: [`${c.guest.fullName} booked ${dates(b)} and paid ${formatINR(b.totalPaise)}.`, ...(b.specialRequests ? [`Requests: ${b.specialRequests}`] : [])],
        details: [...core, ["Guest", c.guest.fullName], ["Email", c.guest.email ?? "—"], ["Phone", c.guest.phone ?? "—"], ["Arriving", b.arrivalTime ? clock(b.arrivalTime) : "Not given"], ["Paid", formatINR(b.totalPaise)]],
        cta: { label: "Open in admin", href: `${c.siteUrl}/admin` },
      };
    case "owner_cancellation":
      return {
        subject: `Cancelled ${b.code}: ${b.unitName}, ${formatDate(b.checkIn)}`,
        preview: `Refund ${refund}`,
        heading: `Cancelled: ${b.unitName}`,
        paragraphs: [`${c.guest.fullName} cancelled ${dates(b)}. The dates are open again.`, `Refund under the policy: ${refund}.`],
        details: [...core, ["Guest", c.guest.fullName], ["Refund", refund]],
        cta: { label: "Open in admin", href: `${c.siteUrl}/admin` },
      };
    case "owner_payment_failed":
      return {
        subject: `Payment failed for ${b.code}`,
        preview: c.extra.reason ?? "A payment attempt failed.",
        heading: "A payment attempt failed.",
        paragraphs: [`A payment for ${b.unitName}, ${dates(b)}, didn't go through: ${c.extra.reason ?? "no reason given"}. The guest can try again while their hold lasts.`],
        details: [...core, ["Guest", c.guest.fullName || "Not signed in yet"]],
      };
  }
}

/** WhatsApp template body variables {{1}}, {{2}}, … and URL-button suffixes. */
export function whatsappParams(template: TemplateName, c: NotifyContext): { body: string[]; urlButtons?: Record<number, string> } {
  const b = c.booking;
  const name = firstName(c.guest.fullName);
  const refund = formatINR(c.extra.refundPaise ?? 0);
  switch (template) {
    case "booking_confirmed":
      return { body: [name, b.unitName, formatDate(b.checkIn, "long"), formatDate(b.checkOut, "long"), b.code], urlButtons: { 0: b.code } };
    case "arrival_reminder_48h":
      return { body: [name, b.unitName, formatDate(b.checkIn, "weekday-long"), clock(b.checkInTime)] };
    case "post_stay_thanks":
      return { body: [name, b.unitName] };
    case "booking_cancelled":
      return { body: [name, b.code, refund] };
    case "refund_issued":
      return { body: [name, refund, b.code] };
    case "payment_issue_late_refund":
      return { body: [name, b.unitName, refund, b.code] };
    case "owner_new_booking":
      return { body: [b.code, b.unitName, dates(b), c.guest.fullName, formatINR(b.totalPaise)] };
    case "owner_cancellation":
      return { body: [b.code, b.unitName, dates(b), refund] };
    case "owner_payment_failed":
      return { body: [b.code, b.unitName, c.extra.reason ?? "no reason given"] };
  }
}
