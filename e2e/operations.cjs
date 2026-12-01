/**
 * Phase 7: the operations admin, end to end, as the OWNER (TOTP) and a MANAGER.
 *   node e2e/operations.cjs <shots-dir> [unit-name]
 * Needs <shots-dir>/../owner-secret.txt from admin-a.cjs (the owner's TOTP secret).
 * Creates a phone booking far ahead, cancels it with an agreed refund, marks the
 * refund done offline, blocks and unblocks dates, makes and turns off an offer code.
 */
const { chromium } = require("playwright");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const { BASE, ok, signIn, toastText, setSecret } = require("./lib.cjs");
const SHOTS = process.argv[2];
const UNIT = process.argv[3] || "The Atelier";
const psql = (sql) => execSync(`psql -h localhost -p 55432 -U postgres -d nova_dev -Atc ${JSON.stringify(sql)}`).toString().trim();
const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

(async () => {
  setSecret(fs.readFileSync(SHOTS + "/../owner-secret.txt", "utf8").trim());
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "UPI ref RF-1234" : undefined));

  console.log("Sign in as OWNER");
  await signIn(page, "owner@urbannova.test", { owner: true });
  await page.getByText("Arriving today").waitFor();
  ok(true, "overview shows today's arrivals and departures");
  await page.screenshot({ path: `${SHOTS}/p7-overview.png`, fullPage: true });

  console.log("Phone booking");
  // A free stretch well ahead (other runs may have used some).
  const unitId = psql(`select id from "Unit" where name='${UNIT}' and "deletedAt" is null limit 1`);
  let from = plus(new Date().toISOString().slice(0, 10), 300 + Math.floor(Math.random() * 200));
  while (psql(`select count(*) from "Booking" where "unitId"='${unitId}' and status in ('HELD','CONFIRMED','CHECKED_IN','COMPLETED') and daterange("checkIn","checkOut") && daterange('${from}'::date, '${plus(from, 4)}'::date)`) !== "0") from = plus(from, 7);
  await page.goto(`${BASE}/admin/bookings/new?unit=${unitId}`, { waitUntil: "networkidle" });
  await page.getByLabel("Check-in").fill(from);
  await page.getByLabel("Check-out").fill(plus(from, 3));
  await page.getByLabel("Full name").fill("Kavya Rao");
  await page.getByLabel("Mobile (WhatsApp)").fill("+919845012345");
  await page.getByLabel("Paid?").selectOption("PAID");
  await page.getByLabel("How").selectOption("Bank transfer");
  await page.getByLabel("Reference (UTR, receipt no.)").fill("UTR998877");
  const total = (await page.getByRole("complementary", { name: "Price" }).locator("dd.display").innerText({ timeout: 15000 })).trim();
  ok(/₹/.test(total), `priced from the residence's rates with GST: ${total}`);
  await page.screenshot({ path: `${SHOTS}/p7-new-booking.png`, fullPage: true });
  await page.getByRole("button", { name: /Confirm booking/ }).click();
  await page.waitForURL(/\/admin\/bookings\/UNS-[A-Z0-9]{6}$/, { timeout: 20000 });
  const code = page.url().split("/").pop();
  ok(psql(`select status || ' ' || source from "Booking" where code='${code}'`) === "CONFIRMED PHONE", `${code} confirmed, source phone`);
  await page.getByRole("link", { name: /Invoice UNS\// }).waitFor();
  ok(true, "paid offline: invoice issued");

  console.log("Overlap is refused");
  await page.goto(`${BASE}/admin/bookings/new?unit=${unitId}`, { waitUntil: "networkidle" });
  await page.getByLabel("Check-in").fill(plus(from, 1));
  await page.getByLabel("Check-out").fill(plus(from, 4));
  await page.getByLabel("Full name").fill("Second Guest");
  await page.getByLabel("Email", { exact: true }).fill("second@urbannova.test");
  await page.getByRole("complementary", { name: "Price" }).locator("dd.display").waitFor();
  await page.getByRole("button", { name: /Confirm booking/ }).click();
  await toastText(page, /already booked or blocked/);
  ok(true, "a phone booking over an existing stay is refused by the database");

  console.log("Booking detail: notes, cancel with an agreed refund, offline refund, credit note");
  await page.goto(`${BASE}/admin/bookings/${code}`, { waitUntil: "networkidle" });
  await page.getByLabel(/Notes for the team/).fill("Prefers a late check-in.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await toastText(page, /Notes saved/);
  await page.getByRole("button", { name: "Cancel booking…" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this booking" });
  await dialog.getByLabel("Refund").selectOption("custom");
  await dialog.getByLabel("Amount (₹)").fill("10000");
  await dialog.getByLabel("Reason (kept in the record)").fill("Agreed on the phone");
  await page.screenshot({ path: `${SHOTS}/p7-cancel.png` });
  await dialog.getByRole("button", { name: /Cancel, refund ₹10,000/ }).click();
  await toastText(page, /Cancelled\. Refund ₹10,000/);
  ok(psql(`select status from "Booking" where code='${code}'`) === "CANCELLED", "cancelled, dates back on sale");
  await page.getByRole("button", { name: "Mark refunded" }).click({ timeout: 15000 });
  await toastText(page, /Marked refunded/);
  await page.getByText(/credit note UNS\/CN\//).waitFor({ timeout: 15000 });
  ok(psql(`select r.status from "Refund" r join "Booking" b on b.id=r."bookingId" where b.code='${code}'`) === "PROCESSED", "offline refund recorded with a GST credit note");
  await page.screenshot({ path: `${SHOTS}/p7-booking.png`, fullPage: true });

  console.log("Calendar: block and unblock, iCal link");
  await page.goto(`${BASE}/admin/calendar?month=${from.slice(0, 7)}`, { waitUntil: "networkidle" });
  const blockForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Block", exact: true }) });
  await blockForm.getByLabel("Residence").selectOption(unitId);
  await blockForm.getByLabel("First night").fill(from);
  await blockForm.getByLabel("Ends (back on sale)").fill(plus(from, 2));
  await blockForm.getByRole("button", { name: "Block", exact: true }).click();
  await toastText(page, /Dates blocked/);
  await page.getByRole("button", { name: new RegExp(`^Owner stay ·`) }).first().waitFor();
  ok(true, "owner block shows on the calendar");
  await page.screenshot({ path: `${SHOTS}/p7-calendar.png`, fullPage: true });
  await page.getByRole("button", { name: new RegExp(`^Owner stay ·`) }).first().click();
  await toastText(page, /Block removed/);
  ok(true, "block removed, dates back on sale");
  const row = page.locator("li").filter({ hasText: UNIT }).filter({ has: page.getByText(/This residence/) }).first();
  if (await row.getByRole("button", { name: "Create link" }).count()) {
    await row.getByRole("button", { name: "Create link" }).click();
    await toastText(page, /Link created/);
  }
  const link = (await row.locator("code").innerText({ timeout: 10000 })).trim();
  const ics = await (await fetch(link)).text();
  ok(ics.startsWith("BEGIN:VCALENDAR") && !ics.includes("Kavya"), "iCal export link works and carries no guest names");

  console.log("Offer code");
  const coupon = `OPS${Date.now().toString(36).toUpperCase().slice(-5)}`;
  await page.goto(`${BASE}/admin/coupons`, { waitUntil: "networkidle" });
  const editor = page.locator("fieldset").filter({ hasText: "New code" });
  await editor.getByLabel("Code").fill(coupon);
  await editor.getByLabel("Percent").fill("15");
  await editor.getByRole("button", { name: "Create code" }).click();
  await toastText(page, /Code created/);
  await page.locator("div").filter({ hasText: new RegExp(`^${coupon}`) }).getByRole("button", { name: "Turn off" }).first().click();
  await toastText(page, /Code turned off/);
  ok(psql(`select kind || ' ' || value || ' ' || active from "Coupon" where code='${coupon}'`) === "PERCENT 1500 false", "offer code created (15%) and turned off");

  console.log("Rates, settings, reports, activity");
  for (const [path, heading] of [["/admin/rates", "Prices, tax and cancellation"], ["/admin/settings", "Your business"], ["/admin/reports", null], ["/admin/audit", "Who changed what"]]) {
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    if (heading) await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
    await page.screenshot({ path: `${SHOTS}/p7-${path.split("/").pop()}.png`, fullPage: true });
  }
  await page.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Save settings" }).click();
  await toastText(page, /Settings saved/);
  ok(true, "settings save");
  const csv = await page.request.get(`${BASE}/api/admin/reports?type=gst`);
  ok(csv.status() === 200 && (await csv.text()).includes("Taxable value (INR)"), "GST register CSV downloads");
  await page.goto(`${BASE}/admin/audit?action=booking.create_manual`, { waitUntil: "networkidle" });
  ok((await page.getByText("booking.create_manual").count()) > 0, "activity log records the phone booking");

  console.log("Manager limits");
  const mctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const m = await mctx.newPage();
  await signIn(m, "manager@urbannova.test");
  await m.goto(`${BASE}/admin/reports`);
  await m.waitForURL(/\/admin\?denied=1/);
  ok(true, "a manager can't open reports");
  await m.goto(`${BASE}/admin/bookings/${code}`, { waitUntil: "networkidle" });
  ok((await m.getByRole("button", { name: /Refund…|Return deposit/ }).count()) === 0, "a manager sees no refund controls");
  const forged = await m.request.get(`${BASE}/api/admin/reports?type=bookings`);
  ok(forged.status() === 403, "and the report CSV refuses them on the server (403)");

  ok(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close();
  console.log("\nAll Phase 7 operations checks passed.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
