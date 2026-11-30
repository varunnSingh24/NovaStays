import { describe, expect, it, vi } from "vitest";
import { MetaCloudProvider } from "@/features/messaging/meta-cloud";
import { toE164 } from "@/features/messaging/provider";

describe("toE164", () => {
  it("normalises common Indian and international formats", () => {
    expect(toE164("+91 98765-43210")).toBe("+919876543210");
    expect(toE164("919876543210")).toBe("+919876543210");
    expect(toE164("+44 (0)20 7946 0958".replace("(0)", ""))).toBe("+442079460958");
  });
  it("rejects things that aren't phone numbers", () => {
    for (const bad of ["", "12345", "+0123456789", "hello"]) expect(() => toE164(bad)).toThrow();
  });
});

function provider(response: { status: number; body: unknown }) {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify(response.body), { status: response.status }));
  const p = new MetaCloudProvider({
    phoneNumberId: "1234567890",
    accessToken: "test-token-xxxxxxxxxxxxxxxx",
    apiVersion: "v23.0",
    otpTemplate: "otp_authentication",
    otpLanguage: "en",
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return { p, fetchImpl };
}

describe("MetaCloudProvider", () => {
  it("sends the OTP through the authentication template, in the body and the copy-code button", async () => {
    const { p, fetchImpl } = provider({ status: 200, body: { messages: [{ id: "wamid.ABC" }] } });
    expect(await p.sendOtp("+919876543210", "482913")).toEqual({ ok: true, providerMessageId: "wamid.ABC" });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v23.0/1234567890/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token-xxxxxxxxxxxxxxxx");
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "919876543210",
      type: "template",
      template: {
        name: "otp_authentication",
        language: { code: "en" },
        components: [
          { type: "body", parameters: [{ type: "text", text: "482913" }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "482913" }] },
        ],
      },
    });
  });

  it("marks throttling and server errors as retryable", async () => {
    expect(await provider({ status: 429, body: { error: { message: "slow down" } } }).p.sendOtp("+919876543210", "1")).toMatchObject({
      ok: false,
      retryable: true,
    });
    expect(await provider({ status: 503, body: {} }).p.sendOtp("+919876543210", "1")).toMatchObject({ ok: false, retryable: true });
  });

  it("marks template and number errors as permanent", async () => {
    const r = await provider({ status: 400, body: { error: { message: "Template name does not exist", code: 132001 } } }).p.sendOtp(
      "+919876543210",
      "1",
    );
    expect(r).toEqual({ ok: false, retryable: false, error: "WhatsApp 400: Template name does not exist" });
  });
});
