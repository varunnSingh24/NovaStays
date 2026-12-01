import { expireStaleHolds } from "@/features/booking/state-machine";
import { processQueuedPhotos } from "@/features/photos/run";
import { db } from "@/lib/db";
import { cronAuthorised } from "@/lib/cron-auth";

/**
 * Every minute: expire unpaid holds, and the safety net for the photo job queue: Vercel Cron (or Supabase pg_cron) calls this
 * every minute. Most jobs never wait for it, because uploads start processing
 * immediately via after(). This picks up retries and anything a crashed run left behind.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  // Unpaid holds past their 15 minutes (housekeeping: new holds sweep their own dates anyway).
  const expiredHolds = await db.$transaction((tx) => expireStaleHolds(tx));
  return Response.json({ expiredHolds, photos: await processQueuedPhotos(260_000) });
}
