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

/**
 * A number that already carries its country code ("+91 98765-43210", or the
 * "919876543210" Supabase stores) → "+919876543210". Throws on anything that
 * can't be E.164. For what a person types, use phoneFromInput.
 */
export function toE164(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  const normalised = digits.startsWith("+") ? digits : `+${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalised)) throw new Error("Not a valid international phone number");
  return normalised;
}

/**
 * A number as a guest or the owner types it. Indian mobiles written the local way
 * (98765 43210, 098765 43210, +91 098765 43210) become +91 numbers, and a leading
 * 00 counts as +. Anything else needs its country code. Throws like toE164.
 */
export function phoneFromInput(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  const indian = digits.match(/^(?:0|\+910|00910)?([6-9]\d{9})$/);
  if (indian) return `+91${indian[1]}`;
  return toE164(digits.startsWith("00") ? `+${digits.slice(2)}` : digits);
}

/** For display: "919876543210" or "+919876543210" → "+91 98765 43210"; other countries as "+<digits>". */
export function displayPhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  const m = d.match(/^91([6-9]\d{4})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : `+${d}`;
}
