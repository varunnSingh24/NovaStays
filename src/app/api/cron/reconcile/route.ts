import { reconcilePayments } from "@/features/payments/webhooks";
import { cronAuthorised } from "@/lib/cron-auth";

/** Every 10 minutes: catch payments and refunds whose webhooks never arrived. */
export const maxDuration = 120;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  return Response.json(await reconcilePayments());
}
