const { chromium } = require("playwright");
const fs = require("node:fs");
const { BASE, ok, toastText } = require("./lib.cjs");
const [SHOTS, PHOTOS, unitId, SP] = process.argv.slice(2);
const L = (page, label) => page.getByLabel(label, { exact: true }).filter({ visible: true });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: SP + "/owner-state.json" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  const go = (tab) => page.goto(`${BASE}/admin/properties/${unitId}/${tab}`, { waitUntil: "networkidle" });
  const saved = () => page.getByText(/Draft saved/).filter({ visible: true }).waitFor();

  console.log("Amenities");
  await go("amenities");
  await page.getByLabel("High-speed Wi-Fi").check();
  await page.getByLabel("Espresso machine").check();
  await saved();
  await L(page, "Amenity").fill("Record player");
  await L(page, "Group").fill("Entertainment");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await toastText(page, /Added “Record player”/);
  await page.getByLabel("Note for Espresso machine").fill("Nespresso Vertuo");
  await saved();
  ok((await page.locator("ol li .display").allInnerTexts()).join("|") === "High-speed Wi-Fi|Espresso machine|Record player", "chosen amenities in order, custom one added");

  console.log("Rules & policies");
  await go("rules");
  await L(page, "Check-in from").fill("14:00");
  await page.getByLabel(/Custom for this property/).check();
  await saved();
  await page.getByRole("button", { name: "Start from the usual five" }).click();
  await page.locator("#hr-b-4").fill("10 pm to 7 am.");
  await saved();
  ok(true, "custom cancellation and house rules saved");

  console.log("Location");
  await go("location");
  await L(page, "Address").fill("12 Lavelle Road, Bengaluru 560001");
  await L(page, "Paste a Google Maps link").fill("https://www.google.com/maps/place/X/@12.9716,77.5946,17z/data=!3d12.971599!4d77.594563");
  await page.getByRole("button", { name: "Use this pin" }).click();
  await saved();
  ok((await L(page, "Latitude").inputValue()) === "12.971599", "pin read from a pasted Maps link");

  console.log("SEO");
  await go("seo");
  await page.locator("label:has(input[name=og])").nth(1).click();
  await saved();
  ok(true, "share image chosen");

  console.log("Floor plan");
  await go("floor-plan");
  await page.locator("input[type=file]").setInputFiles(SP + "/plan-bad.svg");
  await toastText(page, /walls/);
  ok(true, "a plan without the conventions is refused with an explanation");
  await page.locator("input[type=file]").setInputFiles(SP + "/plan-good.svg");
  await toastText(page, /3 rooms found/);
  await page.waitForLoadState("networkidle");
  const plan = page.getByRole("application", { name: /Floor plan/ });
  await plan.waitFor();
  const html = await plan.innerHTML();
  ok(!/script|onload/.test(html), "stored plan is sanitised");
  const b = await plan.boundingBox();
  await plan.click({ position: { x: b.width * 0.75, y: b.height * 0.3 } });
  ok((await page.getByLabel("Room", { exact: true }).first().inputValue()) === "Bedroom 1", "hotspot snaps to the nearest room");
  await page.getByRole("button", { name: "Save hotspots" }).click();
  await toastText(page, /Floor plan saved/);
  await page.screenshot({ path: SHOTS + "/floor-plan.png", fullPage: true });

  console.log("Publish changes → public page");
  await page.getByRole("button", { name: "Publish changes" }).click();
  await toastText(page, /Changes are live/);
  const pub = await (await fetch(BASE + "/residences/atelier")).text();
  ok(pub.includes("Record player") && pub.includes("Nespresso Vertuo"), "amenities on the public page");
  ok(pub.includes("Quiet hours") && pub.includes("Full refund up to 7 days"), "house rules and cancellation on the public page");

  console.log("Brand library");
  await page.goto(BASE + "/admin/brand-photos", { waitUntil: "networkidle" });
  await page.locator("input[type=file][multiple]").setInputFiles(PHOTOS + "/dawn.jpg");
  for (let i = 0; i < 60 && !(await page.locator("ul li img[src*='/public/photos/']").count()); i++) await page.waitForTimeout(1000);
  ok((await page.locator("ul li img[src*='/public/photos/']").count()) >= 1, "brand photo uploaded and processed");
  await page.screenshot({ path: SHOTS + "/brand.png" });
  await browser.close();
  console.log("PART C PASSED");
})().catch((e) => { console.error(e.message); process.exit(1); });
