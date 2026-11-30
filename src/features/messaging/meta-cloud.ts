import type { MessagingProvider, SendResult, TemplateParams } from "./provider";

/**
 * Meta WhatsApp Cloud API.
 * Templates must be created and approved in WhatsApp Manager first. The OTP
 * template must be of category AUTHENTICATION with a "Copy code" button.
 */
export type MetaCloudConfig = {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  otpTemplate: string;
  otpLanguage: string;
  fetchImpl?: typeof fetch;
};

export class MetaCloudProvider implements MessagingProvider {
  readonly name = "meta-cloud";
  constructor(private cfg: MetaCloudConfig) {}

  async sendOtp(toE164: string, code: string): Promise<SendResult> {
    // Authentication templates take the code in the body AND in the copy-code button.
    return this.sendTemplate(toE164, this.cfg.otpTemplate, this.cfg.otpLanguage, {
      body: [code],
      urlButtons: { 0: code },
    });
  }

  async sendTemplate(toE164: string, template: string, language: string, params: TemplateParams = {}): Promise<SendResult> {
    const components: unknown[] = [];
    if (params.body?.length) {
      components.push({ type: "body", parameters: params.body.map((text) => ({ type: "text", text })) });
    }
    for (const [index, text] of Object.entries(params.urlButtons ?? {})) {
      components.push({ type: "button", sub_type: "url", index: String(index), parameters: [{ type: "text", text }] });
    }

    const res = await (this.cfg.fetchImpl ?? fetch)(
      `https://graph.facebook.com/${this.cfg.apiVersion}/${this.cfg.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${this.cfg.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toE164.replace(/^\+/, ""),
          type: "template",
          template: { name: template, language: { code: language }, components },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );

    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (res.ok) return { ok: true, providerMessageId: json.messages?.[0]?.id ?? null };

    // 429 / 5xx and Meta's throttling codes are worth retrying; template or number errors aren't.
    const retryable = res.status === 429 || res.status >= 500 || json.error?.code === 130429 || json.error?.code === 131056;
    return { ok: false, retryable, error: `WhatsApp ${res.status}: ${json.error?.message ?? "unknown error"}` };
  }
}
