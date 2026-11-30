import { Webhook } from "standardwebhooks";
import { z } from "zod";
import type { MessagingProvider } from "@/features/messaging/provider";
import { toE164 } from "@/features/messaging/provider";

/**
 * Supabase Auth "Send SMS" hook → WhatsApp.
 *
 * When a guest signs in with their phone, Supabase generates the OTP and calls
 * this hook instead of an SMS gateway, so no DLT registration is needed (see
 * docs/PLAN.md #5). We verify Supabase's signature (Standard Webhooks), rate-limit
 * per number, and send the code through an approved WhatsApp authentication template.
 */

const payloadSchema = z.object({
  user: z.object({ id: z.string(), phone: z.string().min(8) }),
  sms: z.object({ otp: z.string().regex(/^\d{4,10}$/) }),
});

export type HookResult = { status: number; body: Record<string, unknown> };

const hookError = (status: number, message: string): HookResult => ({
  status,
  // The error shape Supabase Auth expects from hooks; it relays `message` to the client.
  body: { error: { http_code: status, message } },
});

export async function handleSendSmsHook(input: {
  rawBody: string;
  headers: Record<string, string>;
  secret: string; // "v1,whsec_…" exactly as shown in the Supabase dashboard
  messaging: Pick<MessagingProvider, "sendOtp">;
  limit: (key: string) => Promise<{ allowed: boolean }>;
}): Promise<HookResult> {
  let verified: unknown;
  try {
    verified = new Webhook(input.secret.replace(/^v1,whsec_/, "")).verify(input.rawBody, input.headers);
  } catch {
    return hookError(401, "Invalid hook signature");
  }

  const parsed = payloadSchema.safeParse(verified);
  if (!parsed.success) return hookError(400, "Unexpected hook payload");

  let phone: string;
  try {
    phone = toE164(parsed.data.user.phone);
  } catch {
    return hookError(400, "That doesn't look like a valid phone number.");
  }

  if (!(await input.limit(`otp:phone:${phone}`)).allowed) {
    return hookError(429, "Too many codes requested. Please wait a few minutes and try again.");
  }

  const sent = await input.messaging.sendOtp(phone, parsed.data.sms.otp);
  if (!sent.ok) {
    console.error("[send-otp-hook] WhatsApp send failed", { userId: parsed.data.user.id, error: sent.error });
    return hookError(sent.retryable ? 503 : 502, "We couldn't send your code on WhatsApp. Please try email instead.");
  }
  return { status: 200, body: {} };
}
