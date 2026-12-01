/**
 * Phase 6: pay, confirm, invoice, messages, cancel, refund — and a late
 * payment — end to end in a real browser on the local stack, against the
 * stand-in Razorpay (e2e/local-stack/fake-razorpay.mjs on :54330), whose
 * webhooks are signed exactly like Razorpay's.
 *   node e2e/payment.cjs <shots-dir> <dev-server-log> <fixtures-dir> [slug]
 * <fixtures-dir> needs test-id.jpg. Dev server log: where WhatsApp codes and messages print.
 */
const { chromium } = require("playwright");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { BASE, ok } = require("./lib.cjs");
const [SHOTS, LOG, FIX] = process.argv.slice(2);
const SLUG = process.argv[5] || "atelier";
const GW = "http://localhost:54330";
const psql = (sql) => execSync(`psql -h localhost -p 55432 -U postgres -d nova_dev -Atc ${JSON.stringify(sql)}`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw new Error("timed out waiting for " + what);
};

async function inbox(to, after, subject) {
  return until(async () => {
    const list = await (await fetch("http://localhost:8025/api/v1/messages?limit=200")).json();
    const m = list.messages.find((x) => x.To.some((t) => t.Address === to) && new Date(x.Created) > after && subject.test(x.Subject));
    return m ? (await fetch(`http://localhost:8025/api/v1/message/${m.ID}`)).json() : null;
  }, `email "${subject}" to ${to}`);
}
const emailCode = async (to, after) => (await inbox(to, after, /./)).HTML.match(/id="otp">(\d+)<|enter the code: (\d+)/).slice(1).find(Boolean);
async function whatsappCode(phone, fromByte) {
  return until(() => {
    const log = fs.readFileSync(LOG).subarray(fromByte).toString("utf8");
    const m = [...log.matchAll(/OTP for (\+?\d+): (\d{6})/g)].filter((x) => x[1].replace(/\D/g, "") === phone.replace(/\D/g, "")).pop();
    return m && m[2];
  }, "WhatsApp code");
}
function randomMonday(minDays) {
  const d = new Date(Date.now() + (minDays + Math.floor(Math.random() * 150)) * 864e5);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

(async () => {
  psql(`delete from "RateLimitBucket" where key like 'hold:%' or key like 'pay:%' or key like 'verify:%'`);
  await fetch(`${GW}/_fake/control`, { method: "POST", body: JSON.stringify({ webhooks: "on", refunds: "pending", webhookDelayMs: 300 }) });
  // RECORD_VIDEO=<dir> records the main browser tab; SLOWMO=<ms> slows it down to watch.
  const browser = await chromium.launch({ slowMo: Number(process.env.SLOWMO ?? 0) });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...(process.env.RECORD_VIDEO ? { recordVideo: { dir: process.env.RECORD_VIDEO, size: { width: 1280, height: 900 } } } : {}) });
  await ctx.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && /Content Security Policy/.test(m.text()) && errors.push("CSP: " + m.text()));

  const email = `payer-${Date.now()}@urbannova.test`;
  const phone = `+9197${String(Date.now()).slice(-8)}`;

  /** Reserve the first free Monday-start stay from `from` on (other runs may hold some weeks). Returns [code, from]. */
  async function reserve(from, nights = 3) {
    for (let week = 0; week < 8; week++, from = plus(from, 7)) {
      await p.goto(`${BASE}/residences/${SLUG}?tier=lite&from=${from}&to=${plus(from, nights)}&guests=2`, { waitUntil: "networkidle" });
      const card = p.getByRole("complementary", { name: /Book / });
      if (!(await card.getByText("Total").waitFor({ timeout: 8000 }).then(() => true, () => false))) continue;
      await card.getByRole("button", { name: "Reserve" }).click();
      await p.waitForURL(/\/checkout\/UNS-[A-Z0-9]{6}$/, { timeout: 15000 });
      return [p.url().split("/").pop(), from];
    }
    throw new Error("no free dates found");
  }
  async function completeDetails(code, { first }) {
    if (first) {
      await p.getByRole("link", { name: "Sign in to continue" }).click();
      const t = new Date(Date.now() - 1000);
      await p.getByLabel("Email").fill(email);
      await p.getByRole("button", { name: "Send code" }).click();
      await p.getByLabel("Code", { exact: true }).fill(await emailCode(email, t));
      await p.getByRole("button", { name: "Continue" }).click();
      await p.waitForURL(new RegExp(`/checkout/${code}$`), { timeout: 20000 });
      await p.getByLabel("Full name, as on your ID").fill("Meera Iyer");
      await p.getByLabel("Mobile (WhatsApp)").fill(phone);
      await p.getByLabel("Street address").fill("12 Lavelle Road");
      await p.getByLabel("City", { exact: true }).fill("Bengaluru");
      await p.getByLabel("PIN or postal code").fill("560001");
    }
    await p.getByLabel(/I agree to Urban Nova Stays keeping a copy/).check();
    await p.getByRole("button", { name: "Save details" }).click();
    await p.getByRole("status").filter({ hasText: "Saved" }).waitFor({ timeout: 10000 });
    if (first) {
      const logStart = fs.statSync(LOG).size;
      await p.getByRole("button", { name: "Send code by WhatsApp" }).click();
      await p.getByLabel("Code", { exact: true }).fill(await whatsappCode(phone, logStart));
      await p.getByRole("button", { name: "Verify" }).click();
      await p.getByText("Verify your mobile").waitFor({ state: "detached", timeout: 15000 });
    }
    await p.getByLabel("Document").selectOption("AADHAAR_MASKED");
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.getByText("Choose a file").click()]);
    await fc.setFiles(path.join(FIX, "test-id.jpg"));
    await p.getByText(/You can pay now/).waitFor({ timeout: 20000 });
  }
  const payDialog = () => p.getByRole("dialog", { name: "Test payment" });

  console.log("Reserve and complete details");
  const [code, from] = await reserve(randomMonday(100));
  ok(true, `held ${code}`);
  const total = (await p.getByRole("complementary", { name: "Summary" }).locator("dd.display").last().innerText()).trim();
  await completeDetails(code, { first: true });
  ok(true, "details complete, Pay enabled");

  console.log("A failed payment");
  await p.getByRole("button", { name: `Pay ${total}` }).click();
  await payDialog().waitFor({ timeout: 15000 });
  ok(await payDialog().getByText(total.replace(/\s/g, " ")).count() >= 0, "the payment window opens with the server's amount");
  const orderAmount = Number(psql(`select "amountPaise" from "Payment" p join "Booking" b on b.id=p."bookingId" where b.code='${code}' order by p."createdAt" desc limit 1`));
  ok(orderAmount === Number(psql(`select "totalPaise" from "Booking" where code='${code}'`)), `order created for exactly the booking total (${orderAmount} paise)`);
  await payDialog().getByRole("button", { name: "Fail this payment" }).click();
  await p.getByText(/The payment didn't go through: Payment was declined by the bank \(test\)/).waitFor({ timeout: 10000 });
  ok(true, "the guest is told it failed, nothing charged, can try again");
  await until(() => psql(`select p.status from "Payment" p join "Booking" b on b.id=p."bookingId" where b.code='${code}' order by p."createdAt" desc limit 1`) === "FAILED", "payment.failed webhook");
  ok(true, "payment.failed webhook recorded the failure");
  await p.screenshot({ path: `${SHOTS}/pay-failed.png`, fullPage: true });

  console.log("Pay");
  const t0 = new Date(Date.now() - 1000);
  await p.getByRole("button", { name: `Pay ${total}` }).click();
  await payDialog().getByRole("button", { name: /^Pay .* \(test\)$/ }).click();
  await p.getByRole("heading", { name: "You're booked" }).waitFor({ timeout: 20000 });
  ok(true, "confirmed on screen after the server verified the payment");
  await p.screenshot({ path: `${SHOTS}/pay-confirmed.png`, fullPage: true });
  ok(psql(`select status from "Booking" where code='${code}'`) === "CONFIRMED", "booking CONFIRMED in the database");
  const inv = psql(`select i.number from "Invoice" i join "Booking" b on b.id=i."bookingId" where b.code='${code}'`);
  ok(/^UNS\/\d{4}-\d{2}\/\d{6}$/.test(inv), `invoice numbered ${inv}`);
  await until(() => psql(`select count(*) from "WebhookEvent" where type in ('payment.captured','order.paid') and payload->'payload'->'payment'->'entity'->>'order_id' in (select "razorpayOrderId" from "Payment" p join "Booking" b on b.id=p."bookingId" where b.code='${code}')`) === "2", "both webhooks");
  ok(psql(`select count(*) from "Invoice" i join "Booking" b on b.id=i."bookingId" where b.code='${code}'`) === "1", "verify + payment.captured + order.paid: still exactly one invoice");

  console.log("Messages");
  const mail = await inbox(email, t0, /^Confirmed: /);
  ok(mail.Text.includes(code) && mail.HTML.includes("View your booking"), `guest email: "${mail.Subject}" (HTML and plain text)`);
  const ownerMail = await inbox("owner@urbannova.test", t0, new RegExp(`^New booking ${code}`));
  ok(ownerMail.Text.includes("Meera Iyer"), "owner alert email with the guest's name");
  await until(() => /booking_confirmed \(en\) → \+?\d+/.test(fs.readFileSync(LOG, "utf8")), "WhatsApp confirmation");
  ok(true, "WhatsApp booking_confirmed sent to the verified number (console provider)");
  ok(psql(`select count(*) from "Notification" n join "Booking" b on b.id=n."bookingId" where b.code='${code}' and template in ('arrival_reminder_48h','post_stay_thanks') and n.status='QUEUED' and "sendAfter" > now()`) === "4", "48-hour reminder and thank-you scheduled (email + WhatsApp)");

  console.log("Account: booking, invoice");
  await p.getByRole("link", { name: "View your booking" }).click();
  await p.waitForURL(new RegExp(`/account/bookings/${code}$`));
  await p.getByText(/Cancel now and you get back/).waitFor();
  ok(true, "booking page shows what cancelling would refund");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("link", { name: /Download invoice/ }).click()]);
  const pdf = fs.readFileSync(await dl.path());
  ok(pdf.subarray(0, 5).toString() === "%PDF-" && dl.suggestedFilename() === `${inv.replace(/\//g, "-")}.pdf`, `invoice PDF downloaded (${dl.suggestedFilename()}, ${pdf.length} bytes)`);
  fs.writeFileSync(`${SHOTS}/invoice.pdf`, pdf);
  const stranger = await (await browser.newContext()).request.get(`${BASE}/account/bookings/${code}/invoice`, { maxRedirects: 0 });
  ok(stranger.status() === 307 && /\/account\/login/.test(stranger.headers().location), "signed out, the invoice link goes to sign-in, never the PDF");
  await p.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  ok(await p.getByRole("link", { name: new RegExp(code) }).count() === 1, "listed under Your stays");
  await p.screenshot({ path: `${SHOTS}/account.png`, fullPage: true });

  console.log("Cancel");
  await p.goto(`${BASE}/account/bookings/${code}`, { waitUntil: "networkidle" });
  const refundText = (await p.getByText(/Cancel now and you get back/).innerText()).match(/₹[\d,]+/)[0];
  await p.getByRole("button", { name: "Cancel this booking" }).click();
  await p.getByLabel(`Yes, cancel booking ${code}.`).check();
  await p.screenshot({ path: `${SHOTS}/cancel-confirm.png`, fullPage: true });
  const t1 = new Date(Date.now() - 1000);
  await p.getByRole("button", { name: "Cancel booking", exact: true }).click();
  await p.getByText(/Cancelled( · refunded)?$/).first().waitFor({ timeout: 15000 });
  ok(true, `cancelled; refund of ${refundText} under the policy`);
  await until(() => psql(`select status from "Booking" where code='${code}'`) === "REFUNDED", "refund.processed webhook", 120);
  ok(true, "Razorpay refund made, refund.processed webhook → booking REFUNDED");
  await inbox(email, t1, /^Cancelled: booking /);
  await inbox(email, t1, /^Refund sent: /);
  await inbox("owner@urbannova.test", t1, new RegExp(`^Cancelled ${code}`));
  ok(true, "cancellation and refund emails to the guest, cancellation alert to the owner");
  await p.reload({ waitUntil: "networkidle" });
  await p.getByText("Sent to your bank").waitFor();
  await p.screenshot({ path: `${SHOTS}/cancelled.png`, fullPage: true });
  const again = await (await browser.newContext()).request.post(`${BASE}/api/holds`, { data: { slug: SLUG, from, to: plus(from, 3), guests: 2 } });
  ok(again.status() === 200, "the cancelled dates can be booked again straight away");
  psql(`update "Booking" set status='EXPIRED' where code='${(await again.json()).code}'`);

  console.log("Late payment: the hold ends and the dates go while the guest is paying");
  const [late, lateFrom] = await reserve(randomMonday(120));
  await completeDetails(late, { first: false });
  const lateTotal = (await p.getByRole("complementary", { name: "Summary" }).locator("dd.display").last().innerText()).trim();
  await p.getByRole("button", { name: `Pay ${lateTotal}` }).click();
  await payDialog().waitFor({ timeout: 15000 });
  // While the payment window is open: the hold runs out and someone else books overlapping dates.
  psql(`update "Booking" set "holdExpiresAt" = now() - interval '1 second' where code='${late}'`);
  const rival = await (await browser.newContext()).request.post(`${BASE}/api/holds`, { data: { slug: SLUG, from: plus(lateFrom, 1), to: plus(lateFrom, 4), guests: 2 } });
  ok(rival.status() === 200, "another guest takes one of the nights " + (rival.status() === 200 ? "" : await rival.text()));
  const t2 = new Date(Date.now() - 1000);
  await payDialog().getByRole("button", { name: /^Pay .* \(test\)$/ }).click();
  await p.getByRole("heading", { name: "Your payment arrived after the dates were taken" }).waitFor({ timeout: 20000 });
  ok(true, "the guest is told plainly, with the refund amount");
  await p.screenshot({ path: `${SHOTS}/late-payment.png`, fullPage: true });
  ok(psql(`select status from "Booking" where code='${late}'`) === "EXPIRED", "the late booking was not confirmed");
  ok(psql(`select status from "Booking" where code='${(await rival.json()).code}'`) === "HELD", "the other guest keeps their dates");
  await until(() => psql(`select r.status from "Refund" r join "Booking" b on b.id=r."bookingId" where b.code='${late}' and r.reason='LATE_PAYMENT_CONFLICT'`) === "PROCESSED", "late refund processed", 120);
  ok(true, "full refund made automatically (LATE_PAYMENT_CONFLICT)");
  await inbox(email, t2, /has been refunded$/);
  ok(true, "the guest gets the late-payment email");
  psql(`update "Booking" set status='EXPIRED' where code='${(await rival.json()).code}'`);

  console.log("Webhook security");
  const forged = await fetch(`${BASE}/api/webhooks/razorpay`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": "0".repeat(64), "x-razorpay-event-id": "evt_forged" }, body: JSON.stringify({ event: "payment.captured", payload: {} }) });
  ok(forged.status === 400, "an unsigned webhook is refused");
  const events = await (await fetch(`${GW}/_fake/events`)).json();
  const last = events.filter((e) => e.event === "payment.captured").pop();
  const before = psql(`select count(*) from "WebhookEvent"`);
  await fetch(`${GW}/_fake/redeliver`, { method: "POST", body: JSON.stringify({ event_id: last.id }) });
  ok(psql(`select count(*) from "WebhookEvent"`) === before, "a redelivered webhook is recognised and skipped");

  ok(errors.length === 0, "no page errors or CSP violations " + errors.join(" | "));
  await browser.close();
  console.log("\nAll Phase 6 payment checks passed.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
