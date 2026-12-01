import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { enqueue } from "@/features/jobs/queue";
import { GUEST_TEMPLATES, type NotifyContext, type TemplateName } from "./templates";

type Tx = Prisma.TransactionClient;

/**
 * Queue a message about a booking, inside the caller's transaction (outbox):
 * it exists if and only if the change it describes committed.
 *
 *  • Guest messages go by email, and by WhatsApp if the guest verified their
 *    number with a WhatsApp code (that's their opt-in).
 *  • Owner messages go to every address in Settings → notifications.
 *  • One row per (booking, template, channel, recipient), so a retry or a
 *    second webhook never sends the same message twice. `key` makes a
 *    template repeatable where it should be (one refund_issued per refund).
 *  • Each row gets a SEND_NOTIFICATION job that runs at `sendAfter`.
 */
export async function notify(
  tx: Tx,
  bookingId: string,
  template: TemplateName,
  opts: { key?: string; sendAfter?: Date; extra?: NotifyContext["extra"] } = {},
) {
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { guest: { select: { email: true, phone: true, phoneVerifiedAt: true } } } });
  const recipients: { channel: "EMAIL" | "WHATSAPP"; to: string }[] = [];
  if (GUEST_TEMPLATES.includes(template)) {
    if (booking.guest.email) recipients.push({ channel: "EMAIL", to: booking.guest.email.toLowerCase() });
    if (booking.guest.phone && booking.guest.phoneVerifiedAt) recipients.push({ channel: "WHATSAPP", to: booking.guest.phone });
  } else {
    const s = await tx.settings.findUnique({ where: { id: 1 }, select: { notifyEmails: true, notifyWhatsapps: true, placeholderFields: true } });
    for (const e of s?.notifyEmails ?? []) if (e.trim()) recipients.push({ channel: "EMAIL", to: e.trim().toLowerCase() });
    for (const w of s?.notifyWhatsapps ?? []) if (w.trim()) recipients.push({ channel: "WHATSAPP", to: w.replace(/[^\d+]/g, "") });
  }
  if (!recipients.length) return [];

  const sendAfter = opts.sendAfter ?? new Date();
  const stored = opts.key ? `${template}:${opts.key}` : template;
  const rows = await tx.notification.createManyAndReturn({
    data: recipients.map((r) => ({ bookingId, channel: r.channel, recipient: r.to, template: stored, payload: (opts.extra ?? {}) as Prisma.InputJsonValue, sendAfter })),
    skipDuplicates: true,
    select: { id: true },
  });
  for (const r of rows) await enqueue(tx, "SEND_NOTIFICATION", { notificationId: r.id }, { dedupeKey: `notify:${r.id}`, runAt: sendAfter, maxAttempts: 6 });
  return rows.map((r) => r.id);
}
