import "server-only";
import { env } from "@/lib/env";
import { consoleProvidersAllowed } from "@/lib/site-mode";

/**
 * Email delivery. Resend in production; Mailpit (a local inbox) or the
 * console in development. Switching provider = one more implementation here
 * and EMAIL_PROVIDER. Messages are sent with the notification id as an
 * idempotency key, so a retried job never sends a duplicate.
 */
export type Email = { to: string; subject: string; html: string; text: string; idempotencyKey: string };
export type EmailResult = { ok: true; providerMessageId: string | null } | { ok: false; retryable: boolean; error: string };

/** "Name <a@b>" → { name, email } */
export function parseAddress(s: string) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(s);
  return m ? { name: m[1].replace(/^"|"$/g, ""), email: m[2] } : { name: "", email: s.trim() };
}

export async function sendEmail(msg: Email): Promise<EmailResult> {
  const cfg = env("email");
  try {
    switch (cfg.EMAIL_PROVIDER) {
      case "console":
        if (!consoleProvidersAllowed()) return { ok: false, retryable: false, error: "console email provider in production" };
        console.info(`[email:console] ${msg.subject} → ${msg.to}\n${msg.text.slice(0, 600)}`);
        return { ok: true, providerMessageId: null };

      case "mailpit": {
        const from = parseAddress(cfg.EMAIL_FROM);
        const res = await fetch(`${cfg.MAILPIT_URL}/api/v1/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            From: { Email: from.email, Name: from.name },
            To: [{ Email: msg.to }],
            ...(cfg.EMAIL_REPLY_TO ? { ReplyTo: [{ Email: parseAddress(cfg.EMAIL_REPLY_TO).email }] } : {}),
            Subject: msg.subject,
            HTML: msg.html,
            Text: msg.text,
            Headers: { "X-Idempotency-Key": msg.idempotencyKey },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return { ok: false, retryable: res.status >= 500, error: `Mailpit ${res.status}: ${await res.text()}` };
        return { ok: true, providerMessageId: ((await res.json()) as { ID?: string }).ID ?? null };
      }

      case "resend": {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": msg.idempotencyKey },
          body: JSON.stringify({ from: cfg.EMAIL_FROM, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, ...(cfg.EMAIL_REPLY_TO ? { reply_to: cfg.EMAIL_REPLY_TO } : {}) }),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
        if (!res.ok) return { ok: false, retryable: res.status === 429 || res.status >= 500, error: `Resend ${res.status}: ${json.message ?? "unknown error"}` };
        return { ok: true, providerMessageId: json.id ?? null };
      }
    }
  } catch (e) {
    return { ok: false, retryable: true, error: e instanceof Error ? e.message : String(e) };
  }
}
