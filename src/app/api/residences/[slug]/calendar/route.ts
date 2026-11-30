import { residenceCalendar } from "@/features/pricing/server";
import { clientKey } from "@/lib/client-key";
import { rateLimit } from "@/lib/rate-limit";

/** GET /api/residences/:slug/calendar — taken nights (no reasons, no guest data) and stay limits, a year ahead. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limit = await rateLimit(`calendar:${clientKey(request)}`, 120, 60);
  if (!limit.allowed) return Response.json({ error: "Too many requests." }, { status: 429 });
  const { slug } = await params;
  const cal = await residenceCalendar(slug);
  if (!cal) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json(cal, { headers: { "Cache-Control": "no-store" } });
}
