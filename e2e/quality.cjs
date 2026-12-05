/**
 * Phase 9: the quality bars (docs/PLAN.md §10), measured.
 *   E2E_BASE=http://localhost:3100 node e2e/quality.cjs <shots-dir> [--admin]
 *   (production build: `next build && next start -p 3100`; --admin also audits the admin as the owner,
 *    which needs <shots-dir>/../owner-secret.txt)
 *
 *  • Accessibility: axe-core (WCAG 2.1 A/AA) on every page type, phone and desktop.
 *    Fails on any serious or critical violation.
 *  • Reduced motion: the homepage with "reduce motion" on is the static tier, complete and error-free.
 *  • JavaScript budgets: compressed JS each page type needs before it's up (the load event),
 *    checked against the budget, plus the total once motion code has arrived afterwards.
 *  • Writes results to <shots-dir>/quality.json.
 */
const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const { BASE, ok, signIn, setSecret } = require("./lib.cjs");
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const SHOTS = process.argv[2];
const ADMIN = process.argv.includes("--admin");
const BUDGET_KB = { "/": 170, "/residences/atelier": 120, checkout: 110 };

async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  });
}

async function jsKB(page) {
  return page.evaluate(() => {
    const load = performance.getEntriesByType("navigation")[0].loadEventEnd;
    const entries = performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script" || /\.js(\?|$)/.test(e.name));
    const kb = (list) => Math.round(list.reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0) / 102.4) / 10;
    return { firstLoad: kb(entries.filter((e) => e.startTime < load)), total: kb(entries) };
  });
}

(async () => {
  const browser = await chromium.launch();
  const results = { a11y: {}, js: {}, reducedMotion: null };
  let serious = 0;

  // A checkout to audit: hold some dates through the API in this browser context.
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await desktop.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
  let from = new Date(Date.now() + (200 + Math.floor(Math.random() * 300)) * 864e5);
  let checkout = null;
  for (let i = 0; i < 10 && !checkout; i++, from = new Date(from.getTime() + 7 * 864e5)) {
    const f = from.toISOString().slice(0, 10);
    const t = new Date(from.getTime() + 3 * 864e5).toISOString().slice(0, 10);
    const r = await desktop.request.post(`${BASE}/api/holds`, { data: { slug: "atelier", from: f, to: t, guests: 2 } });
    if (r.ok()) checkout = (await r.json()).next;
  }
  ok(Boolean(checkout), `hold for the checkout audit: ${checkout}`);

  const pages = ["/", "/stay", "/residences/atelier", checkout, "/terms", "/cancellation-refund", "/contact", "/account/login", "/admin/login", "/no-such-page"];
  for (const [label, ctx] of [["desktop", desktop], ["phone", await browser.newContext({ ...devices["iPhone 13"] })]]) {
    if (label === "phone") await ctx.addInitScript(() => sessionStorage.setItem("uns:preloaded", "1"));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const path of pages) {
      if (label === "phone" && path === checkout) continue; // the hold cookie lives in the desktop context
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const key = path === checkout ? "checkout" : path;
      if (label === "desktop" && ["/", "/residences/atelier", checkout].includes(path)) results.js[key] = await jsKB(page);
      const v = await axe(page);
      results.a11y[`${label} ${key}`] = v;
      const bad = v.filter((x) => x.impact === "serious" || x.impact === "critical");
      serious += bad.length;
      console.log(`  ${bad.length ? "✗" : "✓"} ${label} ${key}: ${v.length ? v.map((x) => `${x.id} (${x.impact})`).join(", ") : "no violations"}`);
      for (const b of bad) console.log(`      ${b.help}: ${b.nodes.join(" | ")}`);
    }
    ok(errors.length === 0, `${label}: no page errors ${errors.join(" | ")}`);
  }

  if (ADMIN) {
    setSecret(fs.readFileSync(SHOTS + "/../owner-secret.txt", "utf8").trim());
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    await signIn(page, "owner@urbannova.test", { owner: true });
    const code = await page.evaluate(async () => null);
    for (const path of ["/admin", "/admin/bookings", "/admin/bookings/new", "/admin/calendar", "/admin/rates", "/admin/coupons", "/admin/reports", "/admin/settings", "/admin/legal", "/admin/audit", "/admin/properties"]) {
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      const v = await axe(page);
      results.a11y[`admin ${path}`] = v;
      const bad = v.filter((x) => x.impact === "serious" || x.impact === "critical");
      serious += bad.length;
      console.log(`  ${bad.length ? "✗" : "✓"} admin ${path}: ${v.length ? v.map((x) => `${x.id} (${x.impact})`).join(", ") : "no violations"}`);
      for (const b of bad) console.log(`      ${b.help}: ${b.nodes.join(" | ")}`);
    }
    void code;
  }

  console.log("Reduced motion");
  const rm = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })).newPage();
  const rmErrors = [];
  rm.on("pageerror", (e) => rmErrors.push(e.message));
  await rm.goto(BASE + "/", { waitUntil: "networkidle" });
  const tier = await rm.evaluate(() => document.documentElement.dataset.tier);
  const preloading = await rm.evaluate(() => document.documentElement.dataset.preloading ?? null);
  await rm.screenshot({ path: `${SHOTS}/p9-reduced-motion.png`, fullPage: true });
  results.reducedMotion = { tier, preloading, errors: rmErrors };
  ok(tier === "static" && !preloading && rmErrors.length === 0, `"reduce motion" gets the static tier, no preloader, no errors (tier=${tier})`);

  console.log("JavaScript before the page is up, compressed (and in total, with motion code loaded after)");
  for (const [k, { firstLoad, total }] of Object.entries(results.js)) console.log(`  ${firstLoad <= BUDGET_KB[k] ? "✓" : "!"} ${k}: ${firstLoad} kB (budget ${BUDGET_KB[k]} kB) · ${total} kB in total`);

  fs.writeFileSync(`${SHOTS}/quality.json`, JSON.stringify(results, null, 2));
  await browser.close();
  ok(serious === 0, `no serious or critical accessibility violations (${serious})`);
  console.log("\nQuality checks done.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
