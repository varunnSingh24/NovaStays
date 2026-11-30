/**
 * Admin idle timeout: a small HMAC-signed cookie holding "last activity" time.
 *
 * Supabase keeps a session alive for as long as its refresh token is valid. For
 * the admin we also want "sign out after N quiet minutes" on the device in
 * question. The proxy refreshes this cookie on every admin request and treats a
 * stale or forged one as signed out.
 *
 * Uses Web Crypto only, so it runs in the proxy, route handlers and tests alike.
 */

export const ADMIN_SEEN_COOKIE = "uns_admin_seen";

const encoder = new TextEncoder();

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Buffer.from(sig).toString("base64url");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Cookie value: `<userId>.<epochMs>.<signature>`, bound to one user. */
export async function signSeen(secret: string, userId: string, atMs: number): Promise<string> {
  const payload = `${userId}.${atMs}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

export type SeenCheck = { valid: true; idleMs: number } | { valid: false; reason: "missing" | "forged" | "other-user" | "expired" };

export async function checkSeen(
  secret: string,
  value: string | undefined,
  userId: string,
  nowMs: number,
  idleLimitMs: number,
): Promise<SeenCheck> {
  if (!value) return { valid: false, reason: "missing" };
  const lastDot = value.lastIndexOf(".");
  const payload = value.slice(0, lastDot);
  const sig = value.slice(lastDot + 1);
  if (lastDot < 0 || !safeEqual(sig, await hmac(secret, payload))) return { valid: false, reason: "forged" };

  const sep = payload.lastIndexOf(".");
  const cookieUser = payload.slice(0, sep);
  const at = Number(payload.slice(sep + 1));
  if (cookieUser !== userId) return { valid: false, reason: "other-user" };
  if (!Number.isFinite(at)) return { valid: false, reason: "forged" };

  const idleMs = nowMs - at;
  if (idleMs > idleLimitMs) return { valid: false, reason: "expired" };
  return { valid: true, idleMs };
}
