import { after } from "next/server";
import { runBookingJobs } from "@/features/jobs/booking-jobs";
import { handleRazorpayWebhook } from "@/features/payments/webhooks";
import { reportError } from "@/features/monitoring/report";

/** POST /api/webhooks/razorpay — see handleRazorpayWebhook. Configure in Razorpay Dashboard → Webhooks. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 1_000_000) return Response.json({ error: "too large" }, { status: 413 });
  const raw = await request.text();
  const r = await handleRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"), request.headers.get("x-razorpay-event-id"));
  if (r.status === 200) after(() => runBookingJobs(30_000).catch((e) => reportError(e, "jobs")));
  return Response.json(r.body, { status: r.status });
}
