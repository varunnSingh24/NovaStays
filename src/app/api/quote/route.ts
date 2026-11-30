import { z } from "zod";
import { quoteResidence } from "@/features/pricing/server";
import { clientKey } from "@/lib/client-key";
import { isISODate } from "@/lib/dates";
import { rateLimit } from "@/lib/rate-limit";

const body = z.object({
  slug: z.string().min(1).max(120),
  from: z.string().refine(isISODate),
  to: z.string().refine(isISODate),
  guests: z.number().int().min(1).max(30),
});

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** POST /api/quote — the server's price for a stay. Prices are never computed or trusted in the browser. */
export async function POST(request: Request) {
  const limit = await rateLimit(`quote:${clientKey(request)}`, 60, 60);
  if (!limit.allowed) return json({ ok: false, reason: "RATE_LIMITED", message: "Too many requests. Wait a moment and try again." }, 429);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, reason: "INVALID", message: "Choose dates and guests." }, 400);
  const q = await quoteResidence(parsed.data);
  return json(q, q.ok || q.reason !== "NOT_FOUND" ? 200 : 404);
}
