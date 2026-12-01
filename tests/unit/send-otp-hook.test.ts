import { Webhook } from "standardwebhooks";
import { describe, expect, it, vi } from "vitest";
import { handleSendSmsHook } from "@/features/auth/send-otp-hook";

// Supabase shows hook secrets as "v1,whsec_<base64>".
const RAW = Buffer.from("supabase-hook-secret-for-tests-32b").toString("base64");
const SECRET = `v1,whsec_${RAW}`;

function signed(payload: unknown, secret = RAW) {
  const body = JSON.stringify(payload);
  const id = "msg_test";
  const ts = new Date();
  const signature = new Webhook(secret).sign(id, ts, body);
  return {
    rawBody: body,
    headers: { "webhook-id": id, "webhook-timestamp": String(Math.floor(ts.getTime() / 1000)), "webhook-signature": signature },
  };
}

const payload = { user: { id: "u1", phone: "919876543210" }, sms: { otp: "482913" } };

function run(overrides: Partial<Parameters<typeof handleSendSmsHook>[0]> & { rawBody: string; headers: Record<string, string> }) {
  const sendOtp = vi.fn(async () => ({ ok: true as const, providerMessageId: "wamid.1" }));
  const limit = vi.fn(async () => ({ allowed: true }));
  return {
    sendOtp,
    limit,
    result: handleSendSmsHook({ secret: SECRET, messaging: { sendOtp }, limit, ...overrides }),
  };
}

describe("Supabase Send SMS hook → WhatsApp", () => {
  it("verifies the signature and sends the code to the E.164 number", async () => {
    const { result, sendOtp, limit } = run(signed(payload));
    expect(await result).toEqual({ status: 200, body: {} });
    expect(sendOtp).toHaveBeenCalledWith("+919876543210", "482913");
    expect(limit).toHaveBeenCalledWith("otp:phone:+919876543210");
  });

  it("verifying a new phone at checkout: sends to user.new_phone (user.phone is empty)", async () => {
    const change = { user: { id: "u2", phone: "", new_phone: "919812345678" }, sms: { otp: "100200", sms_type: "phone_change" } };
    const { result, sendOtp } = run(signed(change));
    expect(await result).toEqual({ status: 200, body: {} });
    expect(sendOtp).toHaveBeenCalledWith("+919812345678", "100200");
  });

  it("rejects a forged request and sends nothing", async () => {
    const forged = signed(payload, Buffer.from("not-the-real-secret-at-all-123456").toString("base64"));
    const { result, sendOtp } = run(forged);
    expect((await result).status).toBe(401);
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("rejects a tampered body even with a real signature", async () => {
    const s = signed(payload);
    const { result, sendOtp } = run({ ...s, rawBody: s.rawBody.replace("482913", "000000") });
    expect((await result).status).toBe(401);
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("returns Supabase's error shape when a number is rate-limited", async () => {
    const s = signed(payload);
    const { result, sendOtp } = run({ ...s, limit: async () => ({ allowed: false }) });
    expect(await result).toEqual({
      status: 429,
      body: { error: { http_code: 429, message: "Too many codes requested. Please wait a few minutes and try again." } },
    });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("surfaces a WhatsApp failure so the guest can fall back to email", async () => {
    const s = signed(payload);
    const { result } = run({ ...s, messaging: { sendOtp: async () => ({ ok: false, retryable: true, error: "boom" }) } });
    expect((await result).status).toBe(503);
  });

  it("rejects payloads without a usable phone or code", async () => {
    expect((await run(signed({ user: { id: "u1", phone: "123" }, sms: { otp: "482913" } })).result).status).toBe(400);
    expect((await run(signed({ user: { id: "u1", phone: "919876543210" }, sms: { otp: "abc" } })).result).status).toBe(400);
  });
});
