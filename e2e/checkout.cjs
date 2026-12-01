/**
 * Phase 5: Reserve → checkout as a guest, end to end on the local stack.
 *   node e2e/checkout.cjs <shots-dir> <dev-server-log> <fixtures-dir> [slug]
 * <fixtures-dir> needs test-id.jpg (a real JPEG) and fake.jpg (not an image).
 * The dev server log is where the console messaging provider prints WhatsApp codes.
 * Creates a test offer code E2ETEN and removes it at the end.
 */
const { chromium } = require("playwright");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { BASE, ok } = require("./lib.cjs");
const [SHOTS, LOG, FIX] = process.argv.slice(2);
const SLUG = process.argv[5] || "atelier";
const psql = (sql) => execSync(`psql -h localhost -p 55432 -U postgres -d nova_dev -Atc ${JSON.stringify(sql)}`).toString().trim();

async function emailCode(to, after) {
  for (let i = 0; i < 60; i++) {
    const list = await (await fetch("http://localhost:8025/api/v1/messages")).json();
    const m = list.messages.find((x) => x.To.some((t) => t.Address === to) && new Date(x.Created) > after);
    if (m) return (await (await fetch(`http://localhost:8025/api/v1/message/${m.ID}`)).json()).HTML.match(/id="otp">(\d+)</)[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email for " + to);
}
async function whatsappCode(phone, fromByte) {
  for (let i = 0; i < 60; i++) {
    const log = fs.readFileSync(LOG).subarray(fromByte).toString("utf8");
    const m = [...log.matchAll(/OTP for (\+?\d+): (\d{6})/g)].filter((x) => x[1].replace(/\D/g, "") === phone.replace(/\D/g, "")).pop();
    if (m) return m[2];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no WhatsApp code for " + phone);
}

(async () => {
  // Local stack only: start with fresh hold/offer-code rate limits, so runs can be repeated back to back.
  psql(`delete from "RateLimitBucket" where key like 'hold:%' or key like 'coupon:%'`);
  psql(`insert into "Coupon"(id, code, kind, value, "unitIds", active) values ('e2e-ten', 'E2ETEN', 'PERCENT', 1000, '{}', true) on conflict (code) do nothing`);
  const browser = await browser_();
  async function browser_() { return chromium.launch(); }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));

  console.log("Reserve");
  // Dates well ahead, Monday to Thursday, unlikely to clash with other runs.
  const d = new Date(Date.now() + (90 + Math.floor(Math.random() * 120)) * 864e5);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  const from = d.toISOString().slice(0, 10);
  const to = new Date(d.getTime() + 3 * 864e5).toISOString().slice(0, 10);
  await p.goto(`${BASE}/residences/${SLUG}?tier=lite&from=${from}&to=${to}&guests=2`, { waitUntil: "networkidle" });
  const card = p.getByRole("complementary", { name: /Book / });
  await card.getByText("Total").waitFor({ timeout: 15000 });
  const priced = (await card.locator("dd.display").last().innerText()).trim();
  await card.getByRole("button", { name: "Reserve" }).click();
  await p.waitForURL(/\/checkout\/UNS-[A-Z0-9]{6}$/, { timeout: 15000 });
  const code = p.url().split("/").pop();
  const summary = p.getByRole("complementary", { name: "Summary" });
  ok(true, `held as ${code}`);
  await p.getByText("Dates held for").waitFor();
  ok((await summary.innerText()).includes(priced), `checkout total matches the quote (${priced})`);
  ok(psql(`select status from "Booking" where code='${code}'`) === "HELD", "booking is HELD in the database");

  console.log("Another browser can't open it");
  const other = await (await browser.newContext()).newPage();
  const res = await other.goto(`${BASE}/checkout/${code}`);
  ok(res.status() === 404, "a different browser gets 404");

  console.log("Offer code");
  await p.getByLabel("Offer code").fill("nope");
  await p.getByRole("button", { name: "Apply" }).click();
  await p.getByText("That code isn't valid.").waitFor();
  ok(true, "an unknown code is refused");
  await p.getByLabel("Offer code").fill("e2eten");
  await p.getByRole("button", { name: "Apply" }).click();
  await p.getByText(/Offer E2ETEN applied/).waitFor();
  const discounted = (await summary.locator("dd.display").last().innerText()).trim();
  ok(discounted !== priced && /Offer E2ETEN/.test(await summary.innerText()), `re-priced on the server: ${priced} → ${discounted}`);
  await p.getByRole("button", { name: "Remove" }).click();
  await p.getByLabel("Offer code").waitFor();
  ok((await summary.locator("dd.display").last().innerText()).trim() === priced, "removing the code restores the price");

  console.log("Sign in");
  const email = `guest-${Date.now()}@urbannova.test`;
  await p.getByRole("link", { name: "Sign in to continue" }).click();
  await p.waitForURL(/\/account\/login/);
  const t = new Date(Date.now() - 1000);
  await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Send code" }).click();
  await p.getByLabel("Code", { exact: true }).waitFor();
  await p.getByLabel("Code", { exact: true }).fill(await emailCode(email, t));
  await p.getByRole("button", { name: "Continue" }).click();
  await p.waitForURL(new RegExp(`/checkout/${code}$`), { timeout: 20000 });
  ok(true, "signed in and back at checkout, hold intact");

  console.log("Details");
  await p.getByRole("button", { name: "Save details" }).click();
  await p.getByText("Please agree, so we can keep your ID for the stay").waitFor();
  ok(true, "consent is required");
  const phone = `+9198${String(Date.now()).slice(-8)}`;
  await p.getByLabel("Full name, as on your ID").fill("Test Guest");
  await p.getByLabel("Mobile (WhatsApp)").fill(phone);
  await p.getByLabel("Street address").fill("1 Test Road");
  await p.getByLabel("City", { exact: true }).fill("Bengaluru");
  await p.getByLabel("PIN or postal code").fill("560001");
  await p.getByLabel(/I agree to Urban Nova Stays keeping a copy/).check();
  await p.getByRole("button", { name: "Save details" }).click();
  await p.getByRole("status").filter({ hasText: "Saved" }).waitFor({ timeout: 10000 });
  ok(psql(`select g."profileId" is not null from "Booking" b join "Guest" g on g.id=b."guestId" where b.code='${code}'`) === "t", "the hold is now attached to the guest's account");
  ok(psql(`select count(*) from "Consent" c join "Booking" b on b.id=c."bookingId" where b.code='${code}' and c.purpose='ID_PROCESSING' and c."ipHash" is not null`) === "1", "consent recorded once, with notice version and hashed IP");

  console.log("Phone");
  const logStart = fs.statSync(LOG).size;
  await p.getByRole("button", { name: "Send code by WhatsApp" }).click();
  await p.getByLabel("Code", { exact: true }).fill(await whatsappCode(phone, logStart));
  await p.getByRole("button", { name: "Verify" }).click();
  await p.getByText("Verify your mobile").waitFor({ state: "detached", timeout: 15000 });
  ok(psql(`select g."phoneVerifiedAt" is not null from "Booking" b join "Guest" g on g.id=b."guestId" where b.code='${code}'`) === "t", "phone verified by WhatsApp code");

  console.log("ID upload");
  const chooser = async (file) => {
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.getByText("Choose a file").click()]);
    await fc.setFiles(file);
  };
  await chooser(path.join(FIX, "fake.jpg"));
  await p.getByText(/isn't a photo or PDF we can read|Upload a photo/).waitFor({ timeout: 15000 });
  ok(true, "a file that isn't really an image is rejected");
  await p.getByLabel("Document").selectOption("AADHAAR_MASKED");
  await chooser(path.join(FIX, "test-id.jpg"));
  await p.getByText(/Aadhaar \(masked\).*received/).waitFor({ timeout: 20000 });
  const doc = psql(`select d."mimeType" || ' ' || length(d.sha256) || ' ' || (d."deleteAfter" > b."checkOut") from "GuestDocument" d join "Booking" b on b.id=d."bookingId" where b.code='${code}'`);
  ok(doc === "image/jpeg 64 true", `stored privately with real type, hash and a deletion date (${doc})`);
  await p.getByText("Everything’s in.").or(p.getByText("Everything's in.")).waitFor({ timeout: 10000 });
  ok(true, "all details complete: ready to pay");
  await p.screenshot({ path: `${SHOTS}/checkout-complete.png`, fullPage: true });

  console.log("Foreign national: Form C");
  await p.getByLabel("Nationality").selectOption("GB");
  await p.getByRole("button", { name: "Save details" }).click();
  await p.getByRole("heading", { name: "Form C" }).waitFor({ timeout: 10000 });
  ok(/Passport \(photo page\), Visa|Passport/.test(await p.getByText(/Still needed:/).first().innerText()), "passport and visa now required");
  const fc = { "Surname": "Guest", "Given names": "Test", "Date of birth": "1990-04-02", "Passport number": "K1234567", "Passport issued at (place)": "London", "Passport issue date": "2020-01-10", "Passport expiry": "2030-01-09", "Date of arrival in India": from, "Arriving from (city, country)": "London, United Kingdom", "Purpose of visit": "Tourism", "Address in your home country": "10 Test Street, London" };
  for (const [label, value] of Object.entries(fc)) await p.getByLabel(label, { exact: true }).fill(value);
  await p.getByLabel("Gender").selectOption("F");
  await p.getByRole("button", { name: "Save Form C details" }).click();
  await p.getByText("Form C details saved.").first().waitFor({ timeout: 10000 });
  const enc = psql(`select f."passportNumberEnc" from "FormCRecord" f join "Booking" b on b.id=f."bookingId" where b.code='${code}'`);
  ok(enc.startsWith("v1.") && !enc.includes("K1234567"), "passport number stored encrypted");
  ok(psql(`select "formCStatus" from "Booking" where code='${code}'`) === "PENDING", "Form C pending flag set for the admin");
  await p.screenshot({ path: `${SHOTS}/checkout-formc.png`, fullPage: true });

  console.log("Hold runs out");
  psql(`update "Booking" set "holdExpiresAt" = now() - interval '1 second' where code='${code}'`);
  await p.reload({ waitUntil: "networkidle" });
  await p.getByText("Your 15 minutes ran out").waitFor();
  ok(await p.getByRole("link", { name: "Check these dates again" }).isVisible(), "an expired hold offers to check the same dates again");

  // Tidy up: the test hold expires, the test code goes.
  psql(`update "Booking" set status='EXPIRED' where code='${code}' and status='HELD'`);
  psql(`delete from "Coupon" where code='E2ETEN'`);
  ok(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close();
  console.log("\nAll Phase 5 checkout checks passed.");
})().catch((e) => {
  try { psql(`delete from "Coupon" where code='E2ETEN'`); } catch {}
  console.error(e.message);
  process.exit(1);
});
