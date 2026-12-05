import { Webhook } from "standardwebhooks";
import { z } from "zod";
import type { MessagingProvider } from "@/features/messaging/provider";
import { toE164 } from "@/features/messaging/provider";
import { reportError } from "@/features/monitoring/report";

/**
 * Supabase Auth "Send SMS" hook → WhatsApp.
 *
 * When a guest signs in with their phone, Supabase generates the OTP and calls
 * this hook instead of an SMS gateway, so no DLT registration is needed (see
 * docs/PLAN.md #5). We verify Supabase's signature (Standard Webhooks), rate-limit
 * per number, and send the code through an approved WhatsApp authentication template.
 */

const payloadSchema = z.object({
  // Signing in with a phone: user.phone. Adding or changing a phone (checkout's
  // "Verify your mobile"): user.phone may be empty and the number is in new_phone.
  user: z.object({ id: z.string(), phone: z.string().optional().default(""), new_phone: z.string().optional() }),
  sms: z.object({ otp: z.string().regex(/^\d{4,10}$/), sms_type: z.string().optional() }),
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

  const { user, sms } = parsed.data;
  const target = sms.sms_type === "phone_change" ? user.new_phone || user.phone : user.phone || user.new_phone;
  let phone: string;
  try {
    phone = toE164(target ?? "");
  } catch {
    return hookError(400, "That doesn't look like a valid phone number.");
  }

  if (!(await input.limit(`otp:phone:${phone}`)).allowed) {
    return hookError(429, "Too many codes requested. Please wait a few minutes and try again.");
  }

  const sent = await input.messaging.sendOtp(phone, parsed.data.sms.otp);
  if (!sent.ok) {
    reportError(new Error(`WhatsApp code not sent: ${sent.error}`), "auth.whatsapp-otp", { retryable: sent.retryable });
    return hookError(sent.retryable ? 503 : 502, "We couldn't send your code on WhatsApp. Please try email instead.");
  }
  return { status: 200, body: {} };
}
