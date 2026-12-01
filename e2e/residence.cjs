/**
 * Phase 4: the property page, as a guest. Needs a published residence with
 * slug "atelier" (any slug: pass it as the second argument) and photos.
 *   node e2e/residence.cjs <shots-dir> [slug]
 * Covers: hero, booking card (calendar, server quote, guests), gallery
 * (keys, drag, focus return), dates from the URL, phone bottom sheet,
 * no horizontal overflow, and the Collection → hero shared-element morph.
 */
const { chromium, devices } = require("playwright");
const out = process.argv[2];
const SLUG = process.argv[3] || "atelier";
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("  ✓ " + m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
  console.log("Desktop (lite)");
  await p.goto(`http://localhost:3000/residences/${SLUG}?tier=lite`, { waitUntil: "networkidle" });
  ok(await p.getByRole("heading", { level: 1, name: /./ }).isVisible(), "hero name");
  await p.screenshot({ path: out + "/r-hero.png" });
  const card = p.getByRole("complementary", { name: /Book / });
  ok(await card.isVisible(), "booking card in the right column");
  const days = card.locator("button[data-date]:not([disabled])");
  await days.first().waitFor();
  await card.getByRole("button", { name: "Next month" }).click();
  await days.nth(12).click(); await days.nth(15).click();
  await card.getByText("Total").waitFor({ timeout: 10000 });
  const txt = await card.innerText();
  ok(/nights? ×/.test(txt) && /CGST/.test(txt), "server quote shows nights, GST and total");
  await card.getByRole("button", { name: "More guests" }).click();
  await p.waitForTimeout(1200);
  console.log("   card:", (await card.innerText()).replace(/\s+/g, " ").slice(0, 300));
  ok(await card.getByRole("button", { name: "Reserve" }).isEnabled(), "Reserve is ready once the stay is priced");
  await p.screenshot({ path: out + "/r-card.png" });
  for (const [i, y] of [1800, 3600, 5600, 8000].entries()) { await p.evaluate((y) => window.scrollTo(0, y), y); await p.waitForTimeout(1300); await p.screenshot({ path: `${out}/r-scroll-${i}.png` }); }

  console.log("Gallery");
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
  const all = p.getByRole("button", { name: /All photos · \d+/ });
  const total = Number((await all.innerText()).match(/\d+/)[0]);
  await all.click();
  const g = p.getByRole("dialog", { name: "Photo gallery" }); await g.waitFor();
  ok((await g.innerText()).includes(`01 / ${String(total).padStart(2, "0")}`), `counter 01 / ${total}`);
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(600);
  ok((await g.innerText()).includes(`02 / ${String(total).padStart(2, "0")}`), "arrow key → 02");
  await p.keyboard.press("End"); await p.waitForTimeout(600);
  ok((await g.innerText()).includes(`${String(total).padStart(2, "0")} / ${String(total).padStart(2, "0")}`), "End → last");
  await p.screenshot({ path: out + "/r-gallery.png" });
  // Drag left on the stage from the last → stays (resists); Home then drag → next.
  await p.keyboard.press("Home"); await p.waitForTimeout(500);
  const box = await g.locator("div.touch-none").boundingBox();
  await p.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2); await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(700);
  ok((await g.innerText()).includes("02 /"), "drag swipes to the next photo");
  await p.keyboard.press("Escape"); await g.waitFor({ state: "detached" });
  ok(await p.evaluate(() => /All photos/i.test(document.activeElement?.textContent ?? "")), "focus returns to the opener");

  console.log("From /stay with dates");
  const F = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), T = new Date(Date.now() + 43 * 864e5).toISOString().slice(0, 10);
  await p.goto(`http://localhost:3000/residences/${SLUG}?tier=lite&from=${F}&to=${T}&guests=2`, { waitUntil: "networkidle" });
  await card.getByText("Total").waitFor({ timeout: 10000 });
  ok(true, "dates from the URL prefill the card and price it");

  console.log("Phone");
  const pc = await b.newContext({ ...devices["iPhone 13"] }); await pc.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
  const q = await pc.newPage(); q.on("pageerror", (e) => errs.push(e.message));
  await q.goto(`http://localhost:3000/residences/${SLUG}`, { waitUntil: "networkidle" });
  await q.screenshot({ path: out + "/r-phone-hero.png" });
  await q.getByRole("button", { name: "Check dates" }).click();
  const sheet = q.getByRole("dialog", { name: /Book / }); await sheet.waitFor();
  const d2 = sheet.locator("button[data-date]:not([disabled])"); await d2.first().waitFor();
  await sheet.getByRole("button", { name: "Next month" }).click();
  await d2.nth(12).click(); await d2.nth(14).click();
  await sheet.getByText("Total").waitFor({ timeout: 10000 });
  ok(true, "bottom sheet prices a stay");
  await q.screenshot({ path: out + "/r-phone-sheet.png" });
  const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(over <= 0, `no horizontal overflow (${over})`);

  console.log("Collection → hero morph (lite)");
  const mc = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await mc.addInitScript(() => {
    sessionStorage.setItem("uns:preloaded", "1");
    window.__vt = [];
    const orig = document.startViewTransition?.bind(document);
    if (orig) document.startViewTransition = (arg) => { const t = orig(arg); t.ready.then(() => window.__vt.push(document.documentElement.getAnimations({ subtree: true }).map((a) => a.effect?.pseudoElement).filter(Boolean).join(","))).catch(() => {}); return t; };
  });
  const m = await mc.newPage();
  await m.goto("http://localhost:3000/?tier=lite", { waitUntil: "networkidle" });
  await m.evaluate(() => document.querySelector("#collection").scrollIntoView()); await m.waitForTimeout(1500);
  await m.locator('#collection a[href^="/residences/"]').filter({ visible: true }).first().click();
  await m.waitForURL(/\/residences\//); await m.waitForTimeout(1200);
  const vt = await m.evaluate(() => window.__vt.join(" "));
  ok(/::view-transition-group\(residence-[^)]+\)/.test(vt) && /::view-transition-old\(residence-/.test(vt) && /::view-transition-new\(residence-/.test(vt), "the card photo morphs into the hero");
  ok(errs.length === 0, "no page errors " + errs.join(" | "));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
