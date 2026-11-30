/**
 * Messaging provider interface. Switching WhatsApp provider (Meta Cloud API →
 * Gupshup, Twilio, Interakt…) means adding one implementation of this interface
 * and setting MESSAGING_PROVIDER. No booking code changes.
 */

export type SendResult = { ok: true; providerMessageId: string | null } | { ok: false; retryable: boolean; error: string };

export type TemplateParams = {
  /** Body variables in order: {{1}}, {{2}}, … */
  body?: string[];
  /** URL-button suffix variables, by button index. */
  urlButtons?: Record<number, string>;
};

export interface MessagingProvider {
  readonly name: string;
  /** One-time passcode via an approved AUTHENTICATION template (copy-code button). */
  sendOtp(toE164: string, code: string): Promise<SendResult>;
  /** Any approved template: confirmations, reminders, owner alerts (Phase 6). */
  sendTemplate(toE164: string, template: string, language: string, params?: TemplateParams): Promise<SendResult>;
}

/** "+91 98765-43210" → "+919876543210". Throws on anything that can't be E.164. */
export function toE164(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  const normalised = digits.startsWith("+") ? digits : `+${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalised)) throw new Error("Not a valid international phone number");
  return normalised;
}
