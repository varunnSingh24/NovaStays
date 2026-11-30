const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const { BASE, ok, signIn, toastText, setSecret } = require("./lib.cjs");
const SHOTS = process.argv[2], PHOTOS = process.argv[3];
const L = (page, label) => page.getByLabel(label, { exact: true }).filter({ visible: true });
const status = (url) => fetch(BASE + url, { redirect: "manual" }).then((r) => ({ code: r.status, loc: r.headers.get("location") }));

async function waitProcessed(page, n, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ready = await page.locator("ul li img[src*='/storage/v1/object/public/photos/']").count();
    const busy = await page.locator(".shimmer").count();
    if (ready >= n && busy === 0) return ready;
    await page.waitForTimeout(1500);
  }
  throw new Error(`photos not processed in time (${await page.locator("ul li img").count()} ready)`);
}

(async () => {
  setSecret(fs.readFileSync(SHOTS + "/../owner-secret.txt", "utf8").trim());
  const browser = await browser_();
  async function browser_() { return chromium.launch(); }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: SHOTS + "/../owner-state.json" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  const unitId = process.argv[4];
  console.log("unit", unitId);

  console.log("Confirm placeholder values");
  await page.goto(`${BASE}/admin/properties/${unitId}/basics`, { waitUntil: "networkidle" });
  if (await page.getByRole("button", { name: "They're right" }).count()) {
    await page.getByRole("button", { name: "They're right" }).click();
    await page.getByText(/Draft saved/).filter({ visible: true }).waitFor();
    await page.reload({ waitUntil: "networkidle" });
  }
  ok(!(await page.getByText(/Confirm the beds/).count()), "placeholders confirmed; 'Confirm the beds' gone");

  console.log("Upload photos");
  await page.getByRole("link", { name: "Photos", exact: true }).click();
  await page.waitForURL(/\/photos$/);
  await page.locator("input[type=file][multiple]").setInputFiles(["living.jpg", "bedroom.jpg", "dawn.jpg", "tiny.jpg", "iphone.heic"].map((f) => `${PHOTOS}/${f}`));
  await page.getByText(/tiny\.jpg is 1000px on its long side/).waitFor({ timeout: 20000 });
  ok(true, "1000px photo rejected in the browser before upload");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: SHOTS + "/photos-uploading.png" });
  const n = await waitProcessed(page, 4, 180000);
  ok(n === 4, "4 photos processed (3 JPG + iPhone HEIC)");
  ok((await page.getByRole("heading", { name: /^Hero/ }).locator("..").innerText()).includes("1"), "first upload became the hero");

  console.log("Edit photos");
  const tile = (name) => page.getByLabel(`${name}. Drag to reorder, or press Enter to edit.`);
  await tile("living.jpg").click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "Set as cover" }).click();
  await toastText(page, /Cover photo set/);
  await L(page, "Room").fill("Living"); await L(page, "Room").blur();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /Use suggestion/ }).click();
  await page.waitForTimeout(800);
  const alt = await L(page, "Alt text").inputValue();
  ok(alt === "The living at The Atelier", `suggested alt text accepted: "${alt}"`);
  const fp = page.getByRole("slider", { name: /Focal point/ });
  const box = await fp.boundingBox();
  await fp.click({ position: { x: box.width * 0.3, y: box.height * 0.6 } });
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + "/photo-editor.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await tile("dawn.jpg").click();
  await L(page, "Time of day").selectOption("DAWN");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload({ waitUntil: "networkidle" });
  ok(await page.getByText("Dawn", { exact: true }).first().isVisible(), "time-of-day tag shows on the tile");
  await page.screenshot({ path: SHOTS + "/photos.png", fullPage: true });

  console.log("Publish");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await toastText(page, /Published/);
  const pub = await status("/residences/the-atelier");
  ok(pub.code === 200, "public page is live (200)");
  const html = await (await fetch(BASE + "/residences/the-atelier")).text();
  ok(html.includes("The Atelier") && html.includes("Quiet rooms above the city."), "public page shows the published content");
  const avif = html.match(/srcSet="([^" ]+\.avif)/)?.[1];
  const img = await fetch(avif);
  ok(img.ok && img.headers.get("content-type") === "image/avif", `variant served from storage (${img.headers.get("content-type")})`);
  const fpos = html.match(/object-position:\s*([\d.]+)% ([\d.]+)%/);
  ok(fpos && Math.abs(fpos[1] - 30) < 2 && Math.abs(fpos[2] - 60) < 2, `focal point applied on the public page (${fpos?.[1]}% ${fpos?.[2]}%)`);
  const pubPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await pubPage.goto(BASE + "/residences/the-atelier", { waitUntil: "networkidle" });
  await pubPage.screenshot({ path: SHOTS + "/public.png" });

  console.log("Draft → preview → publish changes");
  await page.goto(`${BASE}/admin/properties/${unitId}/basics`, { waitUntil: "networkidle" });
  await L(page, "Tagline").fill("Calm, high above the city.");
  await page.getByText(/Draft saved/).filter({ visible: true }).waitFor();
  ok(!(await (await fetch(BASE + "/residences/the-atelier")).text()).includes("Calm, high above"), "draft is NOT on the public page");
  const prev = await ctx.newPage();
  await prev.goto(`${BASE}/api/admin/preview?unit=${unitId}`, { waitUntil: "networkidle" });
  ok((await prev.content()).includes("Calm, high above") && (await prev.getByText(/^Preview ·/).isVisible()), "preview shows the draft with a banner");
  await prev.screenshot({ path: SHOTS + "/preview.png" });
  await prev.getByRole("link", { name: "Exit preview" }).click();
  await prev.close();
  await page.getByRole("button", { name: "Publish changes" }).click();
  await toastText(page, /Changes are live/);
  ok((await (await fetch(BASE + "/residences/the-atelier")).text()).includes("Calm, high above"), "published change is live immediately (revalidated)");

  console.log("Rename keeps old links working");
  await L(page, "Web address").fill("atelier");
  await page.getByText(/Draft saved/).filter({ visible: true }).waitFor();
  await page.getByRole("button", { name: "Publish changes" }).click();
  await toastText(page, /Changes are live/);
  const t0 = Date.now();
  let old = await status("/residences/the-atelier");
  while (old.code !== 308 && Date.now() - t0 < 10000) { await new Promise((r) => setTimeout(r, 200)); old = await status("/residences/the-atelier"); }
  console.log(`    (redirect visible after ${Date.now() - t0} ms)`);
  ok(old.code === 308 && old.loc.endsWith("/residences/atelier"), `old address redirects (${old.code} → ${old.loc})`);
  ok((await status("/residences/atelier")).code === 200, "new address is live");

  console.log("Delete an in-use photo");
  await page.goto(`${BASE}/admin/properties/${unitId}/photos`, { waitUntil: "networkidle" });
  await tile("living.jpg").click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("heading", { name: "Choose a replacement first" }).waitFor();
  ok(await page.getByText(/Cover photo/).filter({ visible: true }).first().isVisible(), "guard explains the photo is the cover");
  await page.getByRole("dialog").getByRole("button", { name: /bedroom/i }).click();
  await page.getByRole("button", { name: "Replace and delete" }).click();
  await toastText(page, /moved to Trash/);
  ok(true, "deleted after choosing a replacement");
  await page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" }).first().click();
  await toastText(page, /Restored/);
  await page.reload({ waitUntil: "networkidle" });
  ok(await tile("living.jpg").isVisible(), "undo restored the photo");
  ok(await tile("bedroom.jpg").getByText("Cover").isVisible(), "the replacement kept the cover role");

  console.log("Duplicate, Trash, permanent delete");
  await page.goto(`${BASE}/admin/properties/${unitId}/basics`, { waitUntil: "networkidle" });
  await page.getByText("More actions ▾").filter({ visible: true }).click();
  await page.getByRole("button", { name: /^Duplicate/ }).filter({ visible: true }).click();
  await page.waitForURL((u) => u.pathname.endsWith("/basics") && !u.pathname.includes(unitId));
  const copyId = page.url().split("/")[5];
  ok((await L(page, "Name").inputValue()) === "The Atelier (copy)", "duplicate created as a draft");
  await page.getByRole("link", { name: "Photos", exact: true }).click();
  ok((await waitProcessed(page, 4, 180000)) === 4, "duplicate's photos copied and processed");
  await page.getByText("More actions ▾").filter({ visible: true }).click();
  await page.getByRole("button", { name: /^Move to Trash/ }).filter({ visible: true }).click();
  await toastText(page, /Moved to Trash/);
  await page.goto(BASE + "/admin/trash", { waitUntil: "networkidle" });
  ok(await page.getByRole("link", { name: "The Atelier (copy)" }).isVisible(), "listed in Trash");
  await page.getByRole("link", { name: "The Atelier (copy)" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await page.getByLabel("Type the property name to confirm").fill("The Atelier (cop");
  ok(await page.getByRole("button", { name: "Delete forever" }).isDisabled(), "permanent delete needs the exact name");
  await page.getByLabel("Type the property name to confirm").fill("The Atelier (copy)");
  await page.getByRole("button", { name: "Delete forever" }).click();
  await page.waitForURL(/\/admin\/trash/);
  ok(!(await page.getByRole("link", { name: "The Atelier (copy)" }).count()), "gone for good");

  console.log("MANAGER limits");
  const m = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(m, "manager@urbannova.test");
  await m.goto(`${BASE}/admin/properties/${unitId}/pricing`, { waitUntil: "networkidle" });
  ok(await m.getByText("Only the owner can change prices.").isVisible() && !(await m.getByRole("button", { name: "Save prices" }).count()), "pricing is read-only for a manager");
  await m.goto(`${BASE}/admin/properties/${unitId}/basics`, { waitUntil: "networkidle" });
  await m.getByText("More actions ▾").filter({ visible: true }).click();
  ok(!(await m.getByRole("button", { name: /Move to Trash/ }).filter({ visible: true }).count()), "manager can't move properties to Trash");
  await m.goto(`${BASE}/admin/properties/${unitId}/photos`, { waitUntil: "networkidle" });
  await m.getByLabel("living.jpg. Drag to reorder, or press Enter to edit.").click();
  ok(!(await m.getByRole("dialog").getByRole("button", { name: "Delete" }).count()), "manager can't delete photos");

  console.log("Phone: photos tab");
  const phone = await (await browser.newContext({ ...devices["iPhone 14"], storageState: SHOTS + "/../owner-state.json" })).newPage();
  await phone.goto(`${BASE}/admin/properties/${unitId}/photos`, { waitUntil: "networkidle" });
  ok((await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "no sideways scroll on a phone");
  await phone.screenshot({ path: SHOTS + "/photos-phone.png" });
  await browser.close();
  console.log("PART B PASSED");
})().catch((e) => { console.error(e.message); process.exit(1); });
