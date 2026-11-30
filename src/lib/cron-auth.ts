import { timingSafeEqual } from "node:crypto";

/** Cron endpoints accept only `Authorization: Bearer $CRON_SECRET` (what Vercel Cron sends). */
export function cronAuthorised(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
