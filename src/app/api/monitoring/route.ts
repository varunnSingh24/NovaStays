import { POST as forward } from "@sentry/nextjs/tunnel";

/**
 * Relay for error reports from browsers (see src/features/monitoring/client.ts).
 * Forwards Sentry envelopes for this site's own DSN only, and never the request
 * headers (so no cookies). With error alerts off (no DSN) there's nothing here.
 */
export async function POST(request: Request) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return new Response(null, { status: 404 });
  return forward(request);
}
