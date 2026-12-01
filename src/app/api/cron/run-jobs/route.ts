import { expireStaleHolds } from "@/features/booking/state-machine";
import { runBookingJobs } from "@/features/jobs/booking-jobs";
import { processQueuedPhotos } from "@/features/photos/run";
import { db } from "@/lib/db";
import { cronAuthorised } from "@/lib/cron-auth";

/**
 * Every minute (Vercel Cron or Supabase pg_cron): expire unpaid holds, send
 * due messages (reminders, thank-yous, retries), process refunds and invoice
 * PDFs, then the photo queue. Most jobs never wait for this: they start right
 * after the request that queued them, via after().
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  // Unpaid holds past their 15 minutes (housekeeping: new holds sweep their own dates anyway).
  const expiredHolds = await db.$transaction((tx) => expireStaleHolds(tx));
  const booking = await runBookingJobs(60_000);
  return Response.json({ expiredHolds, booking, photos: await processQueuedPhotos(200_000) });
}
