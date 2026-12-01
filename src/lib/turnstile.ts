import "server-only";

/**
 * Cloudflare Turnstile (bot check) for Reserve. When TURNSTILE_SECRET_KEY isn't
 * set (local development) the check is skipped; rate limits still apply.
 * Set both Turnstile keys in production (.env.example).
 */
export async function verifyTurnstile(token: string | null | undefined, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === "production") console.warn("[turnstile] TURNSTILE_SECRET_KEY is not set: Reserve has no bot check");
    return true;
  }
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const data = (await r.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
