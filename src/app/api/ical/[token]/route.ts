import { exportIcs } from "@/features/ops/ical";
import { clientKey } from "@/lib/client-key";
import { rateLimit } from "@/lib/rate-limit";

/**
 * GET /api/ical/<secret>.ics — a residence's busy dates for other channels
 * (Airbnb, Booking.com, Google Calendar). The secret in the URL is the only
 * key; regenerate it in the admin if it leaks. No guest details are included.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimit(`ical:${clientKey(request)}`, 120, 3600)).allowed) return new Response("Too many requests", { status: 429 });
  const ics = /^[A-Za-z0-9_-]{20,64}(\.ics)?$/.test(token) ? await exportIcs(token.replace(/\.ics$/, "")) : null;
  if (!ics) return new Response("Not found", { status: 404 });
  return new Response(ics, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" },
  });
}
