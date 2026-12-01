import "server-only";
import { creditNotePdf, invoicePdf } from "@/features/invoices/file";
import { markNotificationFailed, sendNotification } from "@/features/notifications/send";
import { processRefund } from "@/features/payments/refunds";
import { db } from "@/lib/db";
import { runJobs, type ClaimedJob } from "./queue";

const field = (job: ClaimedJob, k: string) => String((job.payload as Record<string, unknown> | null)?.[k] ?? "");

/**
 * Messages, refunds and invoice PDFs. Runs right after the request that
 * queued them (via after()) and every minute from cron for retries and
 * scheduled messages (reminders, thank-yous).
 */
export function runBookingJobs(budgetMs = 60_000) {
  return runJobs(
    db,
    {
      SEND_NOTIFICATION: async (job) => {
        await sendNotification(field(job, "notificationId"));
      },
      PROCESS_REFUND: (job) => processRefund(field(job, "refundId")),
      ISSUE_INVOICE: async (job) => {
        if (field(job, "creditNoteId")) await creditNotePdf(field(job, "creditNoteId"));
        else await invoicePdf(field(job, "bookingId"));
      },
    },
    {
      budgetMs,
      onGiveUp: async (job, message) => {
        if (job.type === "SEND_NOTIFICATION") await markNotificationFailed(field(job, "notificationId"), message);
        if (job.type === "PROCESS_REFUND") await db.refund.update({ where: { id: field(job, "refundId") }, data: { error: `Gave up after ${job.attempts} tries: ${message}` } }).catch(() => {});
      },
    },
  );
}
