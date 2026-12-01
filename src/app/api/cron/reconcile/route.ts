import { syncAllFeeds } from "@/features/ops/ical";
import { reconcilePayments } from "@/features/payments/webhooks";
import { cronAuthorised } from "@/lib/cron-auth";

/** Every 10 minutes: payments and refunds whose webhooks never arrived, and other channels' calendars (iCal). */
export const maxDuration = 120;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  const [payments, calendars] = await Promise.all([reconcilePayments(), syncAllFeeds()]);
  return Response.json({ payments, calendars });
}
