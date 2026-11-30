import "server-only";
import { createHash } from "node:crypto";

/**
 * A stable, anonymous key for the caller, for rate limiting. The IP is hashed
 * (with a per-deployment salt) so no address is ever stored.
 */
export function clientKey(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const salt = process.env.RATE_LIMIT_SALT ?? process.env.CRON_SECRET ?? "local";
  return createHash("sha256").update(`${salt}:${ip}`).digest("base64url").slice(0, 22);
}
