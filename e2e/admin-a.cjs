const { chromium } = require("playwright");
const fs = require("node:fs");
const { BASE, ok, signIn, toastText, getSecret } = require("./lib.cjs");
const SHOTS = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));

  console.log("Sign in as OWNER");
  await signIn(page, "owner@urbannova.test", { owner: true });
  ok(true, "owner signed in with TOTP");
  fs.writeFileSync(SHOTS + "/../owner-secret.txt", getSecret());
  await ctx.storageState({ path: SHOTS + "/../owner-state.json" });

  console.log("Properties list");
  await page.goto(BASE + "/admin/properties", { waitUntil: "networkidle" });
  const names = async () => page.locator("ol > li a.display").allInnerTexts();
  // Every property that isn't in Trash (the count comes from the database, so added test properties don't break it).
  const { execFileSync } = require("node:child_process");
  const live = Number(execFileSync("psql", [process.env.E2E_DB ?? "postgresql://postgres@localhost:55432/nova_dev", "-XAtc", `select count(*) from "Unit" where "deletedAt" is null`]).toString());
  ok((await names()).length === live, `${live} properties listed`);
  await page.screenshot({ path: SHOTS + "/properties.png", fullPage: true });

  // Keyboard reorder (dnd-kit): focus the 3rd handle, lift, move up twice, drop.
  const before = await names();
  await page.getByRole("button", { name: `Reorder ${before[2]}` }).focus();
  await page.keyboard.press("Space"); await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp"); await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp"); await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await toastText(page, /Order saved/);
  await page.reload({ waitUntil: "networkidle" });
  const after = await names();
  ok(after[0] === before[2] && after[1] === before[0], `reorder persisted (${after.slice(0, 3).join(", ")})`);
  ok((await page.locator("ol > li button[aria-label^='Reorder']").first().innerText()) === "01", "numbers follow the new order");
  await page.getByRole("button", { name: `Reorder ${after[0]}` }).focus();
  await page.keyboard.press("Space"); await page.waitForTimeout(150);
  await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150);
  await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await toastText(page, /Order saved/);

  console.log("Edit Residence 01 (autosave drafts)");
  await page.getByRole("link", { name: "Residence 01" }).first().click();
  await page.waitForURL(/\/basics$/);
  await page.getByLabel("Name", { exact: true }).filter({ visible: true }).fill("The Atelier");
  await page.getByText(/Draft saved/).waitFor();
  ok((await page.getByLabel("Web address", { exact: true }).filter({ visible: true }).inputValue()) === "the-atelier", "address followed the name before first publish");
  await page.getByLabel("Type", { exact: true }).filter({ visible: true }).selectOption("ONE_BHK");
  await page.getByLabel("Max guests", { exact: true }).filter({ visible: true }).fill("3");
  await page.getByLabel("Beds", { exact: true }).filter({ visible: true }).fill("1");
  await page.getByLabel("Bathrooms", { exact: true }).filter({ visible: true }).fill("1.5");
  await page.getByLabel("Area (sq ft)", { exact: true }).filter({ visible: true }).fill("1180");
  await page.getByLabel("View", { exact: true }).filter({ visible: true }).fill("City skyline");
  await page.getByLabel("Tagline", { exact: true }).filter({ visible: true }).fill("Quiet rooms above the city.");
  await page.locator("[aria-label='Story']").click();
  await page.keyboard.type("Morning light reaches the living room first.");
  await page.waitForTimeout(1200);
  await page.getByText(/Unpublished changes/).first().waitFor();
  ok(true, "header shows unpublished changes");

  await page.getByLabel("Bathrooms", { exact: true }).filter({ visible: true }).fill("1.25");
  await page.getByText("Whole or half baths").waitFor();
  ok(true, "invalid value is refused inline (1.25 baths)");
  await page.getByLabel("Bathrooms", { exact: true }).filter({ visible: true }).fill("1.5");
  await page.waitForTimeout(1200);

  const pub = await page.evaluate(() => fetch("/residences/the-atelier").then((r) => r.status));
  ok(pub === 404, "draft property is not public yet");

  console.log("Publish is blocked until ready");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("heading", { name: "Not ready yet" }).waitFor();
  const blockers = await page.locator("dialog ul li").allInnerTexts();
  ok(blockers.some((b) => /nightly rate/.test(b)) && blockers.some((b) => /photo/.test(b)), `blockers listed: ${blockers.join(" | ")}`);
  await page.screenshot({ path: SHOTS + "/blockers.png" });
  await page.getByRole("button", { name: "OK" }).click();
  ok((await page.evaluate(() => fetch("/residences/the-atelier").then((r) => r.status))) === 404, "blocked publish changed nothing");

  console.log("Pricing (OWNER)");
  await page.getByRole("link", { name: "Pricing", exact: true }).click();
  await page.getByLabel("Nightly rate (₹)", { exact: true }).filter({ visible: true }).fill("18500");
  await page.getByLabel("Weekend nightly (₹)", { exact: true }).filter({ visible: true }).fill("22000");
  await page.getByLabel("Minimum nights", { exact: true }).filter({ visible: true }).fill("2");
  await page.getByLabel("Cleaning fee (₹)", { exact: true }).filter({ visible: true }).fill("1500");
  await page.getByLabel("Extra guest (₹ / night)", { exact: true }).filter({ visible: true }).fill("2000");
  await page.getByRole("button", { name: "+ Add a season" }).click();
  await page.getByLabel("Name", { exact: true }).filter({ visible: true }).fill("Diwali");
  await page.getByLabel("Nightly ₹", { exact: true }).filter({ visible: true }).fill("26000");
  await page.getByRole("button", { name: "Save prices" }).click();
  await toastText(page, /Prices saved/);
  ok(true, "prices saved");
  await page.screenshot({ path: SHOTS + "/pricing.png", fullPage: true });

  await page.getByRole("link", { name: "Basics", exact: true }).click();
  await page.waitForURL(/\/basics$/);
  await page.screenshot({ path: SHOTS + "/basics.png", fullPage: true });
  await browser.close();
  console.log("PART A PASSED");
})().catch((e) => { console.error(e.message); process.exit(1); });
