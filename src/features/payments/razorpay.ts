import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay REST client: the handful of calls the booking flow needs, over
 * fetch with Basic auth (no SDK). Amounts are always paise.
 *
 * The same client talks to the local stand-in gateway in development and
 * tests (e2e/local-stack/fake-razorpay.mjs) by pointing `apiBase` at it, so
 * the code that runs in production is the code that's tested.
 */

export type RazorpayOrder = { id: string; amount: number; currency: string; receipt: string | null; status: "created" | "attempted" | "paid"; notes: Record<string, string> };
export type RazorpayPayment = {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method: string | null;
  captured: boolean;
  amount_refunded: number;
  error_code: string | null;
  error_description: string | null;
  email?: string | null;
  contact?: string | null;
};
export type RazorpayRefund = { id: string; payment_id: string; amount: number; status: "pending" | "processed" | "failed"; receipt?: string | null; notes?: Record<string, string> };

export class RazorpayError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
  ) {
    super(message);
  }
  /** Worth trying again later: rate limits, Razorpay outages, network trouble. */
  get retryable() {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export type RazorpayConfig = { keyId: string; keySecret: string; webhookSecret: string; apiBase: string; fetchImpl?: typeof fetch };

export class Razorpay {
  constructor(private cfg: RazorpayConfig) {}

  get keyId() {
    return this.cfg.keyId;
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await (this.cfg.fetchImpl ?? fetch)(`${this.cfg.apiBase.replace(/\/$/, "")}/v1${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.cfg.keyId}:${this.cfg.keySecret}`).toString("base64")}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
    } catch (e) {
      throw new RazorpayError(`Razorpay unreachable: ${e instanceof Error ? e.message : e}`, 0, null);
    }
    const json = (await res.json().catch(() => ({}))) as { error?: { code?: string; description?: string } };
    if (!res.ok) throw new RazorpayError(`Razorpay ${res.status}: ${json.error?.description ?? "unknown error"}`, res.status, json.error?.code ?? null);
    return json as T;
  }

  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    // payment_capture: capture automatically once authorised (no manual capture step).
    return this.call<RazorpayOrder>("POST", "/orders", { amount: input.amountPaise, currency: "INR", receipt: input.receipt, notes: input.notes, payment_capture: 1 });
  }
  fetchPayment(paymentId: string) {
    return this.call<RazorpayPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`);
  }
  async orderPayments(orderId: string) {
    return (await this.call<{ items: RazorpayPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`)).items;
  }
  async paymentRefunds(paymentId: string) {
    return (await this.call<{ items: RazorpayRefund[] }>("GET", `/payments/${encodeURIComponent(paymentId)}/refunds`)).items;
  }
  fetchRefund(refundId: string) {
    return this.call<RazorpayRefund>("GET", `/refunds/${encodeURIComponent(refundId)}`);
  }

  /**
   * Idempotent refund: our key goes in `receipt` and `notes`, and before
   * creating we look for a refund that already carries it. A retry after a
   * timeout (refund created, response lost) finds it instead of refunding twice.
   */
  async refund(paymentId: string, amountPaise: number, idempotencyKey: string, notes: Record<string, string> = {}) {
    const existing = (await this.paymentRefunds(paymentId)).find((r) => r.receipt === idempotencyKey || r.notes?.idempotencyKey === idempotencyKey);
    if (existing) return existing;
    return this.call<RazorpayRefund>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, {
      amount: amountPaise,
      speed: "normal",
      receipt: idempotencyKey.slice(0, 40),
      notes: { ...notes, idempotencyKey },
    });
  }

  /** Checkout handler: signature = HMAC-SHA256(order_id + "|" + payment_id, key secret). */
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
    return safeEqualHex(hmac(`${orderId}|${paymentId}`, this.cfg.keySecret), signature);
  }
  /** Webhooks: X-Razorpay-Signature = HMAC-SHA256(raw body, webhook secret). */
  verifyWebhookSignature(rawBody: string, signature: string | null) {
    return Boolean(signature) && safeEqualHex(hmac(rawBody, this.cfg.webhookSecret), signature!);
  }
}

export const hmac = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");

function safeEqualHex(expected: string, given: string) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
