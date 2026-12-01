#!/usr/bin/env node
/**
 * Local stand-in for Razorpay, for development and end-to-end tests only.
 * Razorpay itself can't be reached from CI or this sandbox, so this mimics
 * exactly the parts the site uses, with the real signatures:
 *
 *   REST (Basic auth)   POST /v1/orders · GET /v1/orders/:id[/payments]
 *                       GET /v1/payments/:id · POST /v1/payments/:id/refund
 *                       GET /v1/payments/:id/refunds · GET /v1/refunds/:id
 *   Checkout            GET /checkout.js: a stand-in for Razorpay Checkout
 *                       (same constructor, options, handler and events)
 *   Webhooks            payment.captured, order.paid, payment.failed,
 *                       refund.processed: POSTed to WEBHOOK_URL, signed with
 *                       HMAC-SHA256(body, WEBHOOK_SECRET), with X-Razorpay-Event-Id
 *   Test controls       POST /_fake/control { webhooks: "on"|"off", webhookDelayMs, refunds: "processed"|"pending"|"fail" }
 *                       POST /_fake/pay { order_id, outcome: "success"|"fail", method } (what the widget calls)
 *                       POST /_fake/redeliver { event_id }: send a webhook again (dedupe tests)
 *
 *   KEY_ID=rzp_test_local KEY_SECRET=… WEBHOOK_SECRET=… WEBHOOK_URL=http://localhost:3000/api/webhooks/razorpay node fake-razorpay.mjs
 * Listens on 54330. State is in memory.
 */
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 54330);
const KEY_ID = process.env.KEY_ID ?? "rzp_test_localstandin";
const KEY_SECRET = process.env.KEY_SECRET ?? "local-standin-key-secret-0123456789";
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "local-standin-webhook-secret";
const WEBHOOK_URL = process.env.WEBHOOK_URL ?? "http://localhost:3000/api/webhooks/razorpay";

const orders = new Map();
const payments = new Map();
const refunds = new Map();
const sent = new Map(); // event id → { body, signature }
const control = { webhooks: "on", webhookDelayMs: 300, refunds: "pending" };

const id = (p) => `${p}_${randomBytes(7).toString("base64url").replace(/[-_]/g, "x")}`;
const now = () => Math.floor(Date.now() / 1000);
const hmac = (s, k) => createHmac("sha256", k).update(s).digest("hex");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": typeof body === "string" ? "application/javascript" : "application/json", ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
const err = (res, status, description, code = "BAD_REQUEST_ERROR") => send(res, status, { error: { code, description } });
const cors = (req) => {
  const o = req.headers.origin ?? "";
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ? { "access-control-allow-origin": o, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, GET, OPTIONS" } : {};
};
const authed = (req) => req.headers.authorization === `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`;
async function body(req) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

async function webhook(event, payload, { force = false } = {}) {
  if (control.webhooks !== "on" && !force) return log("webhook suppressed", event);
  const eventId = id("evt");
  const raw = JSON.stringify({ entity: "event", account_id: "acc_localstandin", event, contains: Object.keys(payload), payload, created_at: now() });
  const signature = hmac(raw, WEBHOOK_SECRET);
  sent.set(eventId, { raw, signature, event });
  await deliver(eventId);
  return eventId;
}
async function deliver(eventId) {
  const { raw, signature, event } = sent.get(eventId);
  await new Promise((r) => setTimeout(r, control.webhookDelayMs));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": signature, "x-razorpay-event-id": eventId }, body: raw });
      log("webhook", event, eventId, "→", r.status);
      if (r.ok) return;
    } catch (e) {
      log("webhook", event, "failed:", e.message);
    }
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}

function paymentsOf(orderId) {
  return [...payments.values()].filter((p) => p.order_id === orderId);
}

// The stand-in checkout widget. Same surface as Razorpay Checkout: new Razorpay(options).open(), .on("payment.failed", fn).
const WIDGET = `(() => {
  const API = new URL(document.currentScript.src).origin;
  function Razorpay(o) { this.o = o; this.h = {}; }
  Razorpay.prototype.on = function (ev, fn) { (this.h[ev] ||= []).push(fn); };
  Razorpay.prototype.open = function () {
    const o = this.o, self = this;
    const wrap = document.createElement("div");
    wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-label", "Test payment");
    wrap.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.6);display:grid;place-items:center;font:14px system-ui,sans-serif";
    const amt = (o.amount / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
    wrap.innerHTML = '<div style="background:#fff;color:#111;padding:24px;width:min(360px,90vw);display:grid;gap:12px">' +
      '<strong>' + (o.name || "") + '</strong><span>' + (o.description || "") + '</span>' +
      '<span>Local test gateway · ' + amt + '</span>' +
      '<label>Method <select data-m><option value="upi">UPI</option><option value="card">Card</option><option value="netbanking">Netbanking</option></select></label>' +
      '<button data-pay style="padding:10px;background:#111;color:#fff">Pay ' + amt + ' (test)</button>' +
      '<button data-fail style="padding:10px">Fail this payment</button>' +
      '<button data-close style="padding:6px">Close</button></div>';
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    const pay = async (outcome) => {
      const r = await fetch(API + "/_fake/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order_id: o.order_id, outcome, method: wrap.querySelector("[data-m]").value }) });
      const j = await r.json();
      close();
      if (outcome === "success") o.handler && o.handler(j);
      else (self.h["payment.failed"] || []).forEach((fn) => fn(j));
    };
    wrap.querySelector("[data-pay]").onclick = () => pay("success");
    wrap.querySelector("[data-fail]").onclick = () => pay("fail");
    wrap.querySelector("[data-close]").onclick = () => { close(); o.modal && o.modal.ondismiss && o.modal.ondismiss(); };
  };
  window.Razorpay = Razorpay;
})();`;

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const p = url.pathname;
    if (req.method === "OPTIONS") return send(res, 204, {}, cors(req));
    if (p === "/checkout.js") return send(res, 200, WIDGET, { "cache-control": "no-store" });
    if (p === "/health") return send(res, 200, { ok: true });

    // ── Test controls (from the widget in the browser, or from tests) ──
    if (p === "/_fake/control" && req.method === "POST") {
      Object.assign(control, await body(req));
      return send(res, 200, control, cors(req));
    }
    if (p === "/_fake/redeliver" && req.method === "POST") {
      const { event_id } = await body(req);
      if (!sent.has(event_id)) return err(res, 404, "no such event");
      await deliver(event_id);
      return send(res, 200, { ok: true });
    }
    if (p === "/_fake/events" && req.method === "GET") return send(res, 200, [...sent.entries()].map(([k, v]) => ({ id: k, event: v.event })));
    if (p === "/_fake/pay" && req.method === "POST") {
      const { order_id, outcome, method = "upi" } = await body(req);
      const order = orders.get(order_id);
      if (!order) return send(res, 404, { error: { code: "BAD_REQUEST_ERROR", description: "order not found" } }, cors(req));
      const pay = { id: id("pay"), entity: "payment", order_id, amount: order.amount, currency: "INR", method, amount_refunded: 0, created_at: now(), email: null, contact: null, error_code: null, error_description: null, status: "captured", captured: true };
      if (outcome !== "success") Object.assign(pay, { status: "failed", captured: false, error_code: "BAD_REQUEST_ERROR", error_description: "Payment was declined by the bank (test)" });
      payments.set(pay.id, pay);
      order.attempts++;
      if (pay.status === "captured") {
        order.status = "paid";
        order.amount_paid = order.amount;
        log("captured", pay.id, "for", order_id, order.amount);
        setTimeout(async () => {
          await webhook("payment.captured", { payment: { entity: pay } });
          await webhook("order.paid", { payment: { entity: pay }, order: { entity: order } });
        }, 0);
        return send(res, 200, { razorpay_payment_id: pay.id, razorpay_order_id: order_id, razorpay_signature: hmac(`${order_id}|${pay.id}`, KEY_SECRET) }, cors(req));
      }
      order.status = "attempted";
      setTimeout(() => webhook("payment.failed", { payment: { entity: pay } }), 0);
      return send(res, 200, { error: { code: pay.error_code, description: pay.error_description, reason: "payment_failed", source: "bank", step: "payment_authorization", metadata: { order_id, payment_id: pay.id } } }, cors(req));
    }

    // ── REST API ──
    if (!p.startsWith("/v1/")) return err(res, 404, "not found");
    if (!authed(req)) return err(res, 401, "The api key provided is invalid", "BAD_REQUEST_ERROR");
    let m;
    if (p === "/v1/orders" && req.method === "POST") {
      const b = await body(req);
      if (!Number.isInteger(b.amount) || b.amount < 100) return err(res, 400, "The amount must be atleast INR 1.00");
      const order = { id: id("order"), entity: "order", amount: b.amount, amount_paid: 0, amount_due: b.amount, currency: b.currency ?? "INR", receipt: b.receipt ?? null, status: "created", attempts: 0, notes: b.notes ?? {}, created_at: now() };
      orders.set(order.id, order);
      log("order", order.id, order.amount, order.receipt);
      return send(res, 200, order);
    }
    if ((m = p.match(/^\/v1\/orders\/([^/]+)$/))) return orders.has(m[1]) ? send(res, 200, orders.get(m[1])) : err(res, 400, "The id provided does not exist");
    if ((m = p.match(/^\/v1\/orders\/([^/]+)\/payments$/))) {
      const items = paymentsOf(m[1]);
      return send(res, 200, { entity: "collection", count: items.length, items });
    }
    if ((m = p.match(/^\/v1\/payments\/([^/]+)$/))) return payments.has(m[1]) ? send(res, 200, payments.get(m[1])) : err(res, 400, "The id provided does not exist");
    if ((m = p.match(/^\/v1\/payments\/([^/]+)\/refunds$/))) {
      const items = [...refunds.values()].filter((r) => r.payment_id === m[1]);
      return send(res, 200, { entity: "collection", count: items.length, items });
    }
    if ((m = p.match(/^\/v1\/payments\/([^/]+)\/refund$/)) && req.method === "POST") {
      const pay = payments.get(m[1]);
      if (!pay || !pay.captured) return err(res, 400, "The payment has not been captured");
      const b = await body(req);
      const amount = b.amount ?? pay.amount - pay.amount_refunded;
      if (amount > pay.amount - pay.amount_refunded) return err(res, 400, "The refund amount provided is greater than amount captured");
      if (control.refunds === "fail") return err(res, 400, "Refund could not be processed (test)");
      const rf = { id: id("rfnd"), entity: "refund", payment_id: pay.id, amount, currency: "INR", receipt: b.receipt ?? null, notes: b.notes ?? {}, status: "pending", speed_requested: b.speed ?? "normal", created_at: now() };
      refunds.set(rf.id, rf);
      pay.amount_refunded += amount;
      pay.status = pay.amount_refunded >= pay.amount ? "refunded" : "captured";
      log("refund", rf.id, amount, "on", pay.id);
      if (control.refunds === "processed") rf.status = "processed";
      else
        setTimeout(() => {
          rf.status = "processed";
          webhook("refund.processed", { refund: { entity: rf }, payment: { entity: pay } });
        }, 800);
      return send(res, 200, rf);
    }
    if ((m = p.match(/^\/v1\/refunds\/([^/]+)$/))) return refunds.has(m[1]) ? send(res, 200, refunds.get(m[1])) : err(res, 400, "The id provided does not exist");
    return err(res, 404, "not found");
  } catch (e) {
    console.error(e);
    err(res, 500, e.message, "SERVER_ERROR");
  }
}).listen(PORT, () => log(`fake Razorpay on http://localhost:${PORT} → webhooks to ${WEBHOOK_URL}`));
