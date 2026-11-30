import "server-only";
import { env } from "@/lib/env";
import { MetaCloudProvider } from "./meta-cloud";
import type { MessagingProvider, SendResult } from "./provider";

/** Development provider: prints instead of sending. Refuses to run in production. */
class ConsoleProvider implements MessagingProvider {
  readonly name = "console";
  async sendOtp(to: string, code: string): Promise<SendResult> {
    if (process.env.NODE_ENV === "production") return { ok: false, retryable: false, error: "console provider in production" };
    console.info(`[messaging:console] OTP for ${to}: ${code}`);
    return { ok: true, providerMessageId: null };
  }
  async sendTemplate(to: string, template: string, language: string, params?: unknown): Promise<SendResult> {
    if (process.env.NODE_ENV === "production") return { ok: false, retryable: false, error: "console provider in production" };
    console.info(`[messaging:console] ${template} (${language}) → ${to}`, params ?? "");
    return { ok: true, providerMessageId: null };
  }
}

let provider: MessagingProvider | undefined;

export function messaging(): MessagingProvider {
  if (provider) return provider;
  const cfg = env("messaging");
  provider =
    cfg.MESSAGING_PROVIDER === "meta"
      ? new MetaCloudProvider({
          phoneNumberId: cfg.WHATSAPP_PHONE_NUMBER_ID,
          accessToken: cfg.WHATSAPP_ACCESS_TOKEN,
          apiVersion: cfg.WHATSAPP_API_VERSION,
          otpTemplate: cfg.WHATSAPP_OTP_TEMPLATE,
          otpLanguage: cfg.WHATSAPP_OTP_TEMPLATE_LANG,
        })
      : new ConsoleProvider();
  return provider;
}

export type { MessagingProvider, SendResult } from "./provider";
