import { processQueuedPhotos } from "@/features/photos/run";
import { cronAuthorised } from "@/lib/cron-auth";

/**
 * Safety net for the job queue: Vercel Cron (or Supabase pg_cron) calls this
 * every minute. Most jobs never wait for it, because uploads start processing
 * immediately via after(). This picks up retries and anything a crashed run left behind.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  return Response.json(await processQueuedPhotos(270_000));
}
