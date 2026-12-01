import "server-only";
import { render } from "@react-email/render";
import { createElement } from "react";
import type { BookingStatus } from "@/generated/prisma/enums";
import { messaging } from "@/features/messaging";
import type { LineItem } from "@/features/pricing/quote";
import type { BookingPolicy } from "@/features/units/public";
import { BookingEmail } from "@/emails/booking-email";
import { db } from "@/lib/db";
import { nightsBetween } from "@/lib/dates";
import { env } from "@/lib/env";
import { sendEmail } from "./email";
import { baseTemplate, emailContent, whatsappParams, type NotifyContext, type TemplateName } from "./templates";

/** Thrown for failures worth retrying (provider down, rate limited). The job queue backs off and tries again. */
export class RetryableSendError extends Error {}

/** Scheduled messages only go out if the booking is still in a state they make sense for. */
const STILL_RELEVANT: Partial<Record<TemplateName, BookingStatus[]>> = {
  arrival_reminder_48h: ["CONFIRMED"],
  post_stay_thanks: ["CONFIRMED", "CHECKED_IN", "COMPLETED"],
};

export async function notifyContext(bookingId: string, extra: NotifyContext["extra"]): Promise<NotifyContext> {
  const [b, s] = await Promise.all([
    db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { unit: { select: { name: true, addressLine: true, placeholderFields: true } }, guest: { select: { fullName: true, email: true, phone: true } } },
    }),
    db.settings.findUnique({ where: { id: 1 }, select: { businessName: true, email: true, phone: true, whatsapp: true, placeholderFields: true } }),
  ]);
  const known = (f: "email" | "phone" | "whatsapp") => (s?.[f] && !s.placeholderFields.includes(f) ? s[f] : null);
  const policy = b.policySnapshot as unknown as BookingPolicy;
  const checkIn = b.checkIn.toISOString().slice(0, 10);
  const checkOut = b.checkOut.toISOString().slice(0, 10);
  return {
    siteUrl: env("site").NEXT_PUBLIC_SITE_URL.replace(/\/$/, ""),
    business: { name: s?.businessName ?? "Urban Nova Stays", email: known("email"), phone: known("phone"), whatsapp: known("whatsapp") },
    booking: {
      code: b.code,
      unitName: b.unit.name,
      unitAddress: b.unit.addressLine && !b.unit.placeholderFields.includes("location") ? b.unit.addressLine : null,
      checkIn,
      checkOut,
      nights: nightsBetween(checkIn, checkOut),
      guests: b.adults + b.children,
      checkInTime: policy?.checkInTime ?? "14:00",
      checkOutTime: policy?.checkOutTime ?? "11:00",
      totalPaise: b.totalPaise,
      lines: b.lineItems as unknown as LineItem[],
      policySummary: policy?.summary ?? null,
      arrivalTime: b.arrivalTime,
      specialRequests: b.specialRequests,
    },
    guest: { fullName: b.guest.fullName, email: b.guest.email, phone: b.guest.phone },
    extra,
  };
}

export async function renderEmail(template: TemplateName, ctx: NotifyContext) {
  const content = emailContent(template, ctx);
  const el = createElement(BookingEmail, { content, business: ctx.business });
  const [html, text] = await Promise.all([render(el), render(el, { plainText: true })]);
  return { subject: content.subject, html, text };
}

/** SEND_NOTIFICATION job: deliver one queued message and record the outcome on its row. */
export async function sendNotification(notificationId: string) {
  const n = await db.notification.findUnique({ where: { id: notificationId }, include: { booking: { select: { id: true, status: true } } } });
  if (!n || n.status !== "QUEUED") return; // already sent, skipped or failed for good
  const template = baseTemplate(n.template);
  const done = (data: { status: "SENT" | "FAILED" | "SKIPPED"; providerMessageId?: string | null; error?: string | null }) =>
    db.notification.update({ where: { id: n.id }, data: { ...data, sentAt: data.status === "SENT" ? new Date() : null } });

  if (!n.booking) return done({ status: "SKIPPED", error: "No booking" });
  const relevant = STILL_RELEVANT[template];
  if (relevant && !relevant.includes(n.booking.status)) return done({ status: "SKIPPED", error: `Booking is ${n.booking.status}` });

  const ctx = await notifyContext(n.booking.id, (n.payload ?? {}) as NotifyContext["extra"]);
  const result =
    n.channel === "EMAIL"
      ? await sendEmail({ to: n.recipient, ...(await renderEmail(template, ctx)), idempotencyKey: n.id })
      : await messaging().sendTemplate(n.recipient, template, "en", whatsappParams(template, ctx));

  if (result.ok) return done({ status: "SENT", providerMessageId: result.providerMessageId, error: null });
  if (result.retryable) {
    await db.notification.update({ where: { id: n.id }, data: { error: result.error } });
    throw new RetryableSendError(result.error);
  }
  return done({ status: "FAILED", error: result.error });
}

/** The job gave up after its last retry: say so on the row, so the admin sees it. */
export async function markNotificationFailed(notificationId: string, error: string) {
  await db.notification.updateMany({ where: { id: notificationId, status: "QUEUED" }, data: { status: "FAILED", error } });
}
