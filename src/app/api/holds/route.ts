import { z } from "zod";
import { getSessionUser } from "@/features/auth/guards";
import { createHold } from "@/features/booking/hold";
import { rememberHold } from "@/features/booking/hold-cookie";
import { clientKey } from "@/lib/client-key";
import { isISODate } from "@/lib/dates";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

const body = z.object({
  slug: z.string().min(1).max(120),
  from: z.string().refine(isISODate),
  to: z.string().refine(isISODate),
  guests: z.number().int().min(1).max(30),
  turnstile: z.string().max(4096).nullable().optional(),
});

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/holds — Reserve. Holds the dates for 15 minutes at the server's
 * price and returns where checkout continues. The price is never taken from
 * the request.
 */
export async function POST(request: Request) {
  const key = clientKey(request);
  const limit = await rateLimit(`hold:${key}`, 8, 10 * 60);
  if (!limit.allowed) return json({ ok: false, reason: "RATE_LIMITED", message: "Too many reservations from this connection. Wait a few minutes and try again." }, 429);

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, reason: "INVALID", message: "Choose dates and guests." }, 400);

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!(await verifyTurnstile(parsed.data.turnstile, ip))) return json({ ok: false, reason: "BOT_CHECK", message: "We couldn't confirm you're not a bot. Reload the page and try again." }, 400);

  // Signed in? The hold goes straight onto their account.
  const user = await getSessionUser();
  if (user) {
    await db.profile.upsert({ where: { id: user.id }, create: { id: user.id, role: "GUEST", email: user.email, phone: user.phone }, update: { lastSeenAt: new Date() } });
  }

  const hold = await createHold({ ...parsed.data, profileId: user?.id ?? null, email: user?.email, phone: user?.phone });
  if (!hold.ok) return json(hold, hold.reason === "TAKEN" ? 409 : 400);
  await rememberHold(hold.code, hold.id);
  return json({ ok: true, code: hold.code, holdExpiresAt: hold.holdExpiresAt.toISOString(), next: `/checkout/${hold.code}` });
}
