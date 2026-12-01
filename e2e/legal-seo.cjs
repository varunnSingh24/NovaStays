/**
 * Phase 8: policy pages, the lawyer-review switch, structured data, sitemap,
 * robots and share images.
 *   node e2e/legal-seo.cjs <shots-dir>
 * Needs <shots-dir>/../owner-secret.txt (owner TOTP). Leaves the Terms page as a draft.
 */
const { chromium } = require("playwright");
const fs = require("node:fs");
const { BASE, ok, signIn, toastText, setSecret } = require("./lib.cjs");
const SHOTS = process.argv[2];

(async () => {
  setSecret(fs.readFileSync(SHOTS + "/../owner-secret.txt", "utf8").trim());
  const browser = await browser_();
  async function browser_() { return chromium.launch(); }
  const visitor = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  visitor.on("pageerror", (e) => errors.push(e.message));
  visitor.on("console", (m) => m.type() === "error" && /Content Security Policy/.test(m.text()) && errors.push(m.text()));
  const robotsMeta = () => visitor.locator('meta[name="robots"]').getAttribute("content").catch(() => null);

  console.log("Policy pages");
  for (const [path, h1] of [["/terms", "Terms of booking"], ["/privacy", "Privacy notice"], ["/cancellation-refund", "Cancellation and refunds"], ["/house-rules", "House rules"], ["/contact", "Contact"]]) {
    await visitor.goto(`${BASE}${path}?tier=static`, { waitUntil: "networkidle" });
    await visitor.getByRole("heading", { name: h1, level: 1 }).waitFor();
    ok(/noindex/.test((await robotsMeta()) ?? "") && (await visitor.getByText(/Draft, awaiting legal review/).count()) === 1, `${path}: draft, says so, kept out of search`);
  }
  await visitor.goto(`${BASE}/cancellation-refund?tier=static`, { waitUntil: "networkidle" });
  ok((await visitor.getByRole("table", { name: /Refund of the stay/ }).count()) > 0, "cancellation page lists the real policies in use, as tables");
  await visitor.screenshot({ path: `${SHOTS}/p8-cancellation.png`, fullPage: true });
  await visitor.goto(`${BASE}/terms?tier=static`, { waitUntil: "networkidle" });
  const terms = await visitor.locator("article").innerText();
  ok(!/\{\{|Needs info/.test(terms), "no raw tokens or 'Needs info' reach the page");
  await visitor.screenshot({ path: `${SHOTS}/p8-terms.png`, fullPage: true });

  console.log("Structured data");
  const ld = async (path) => {
    await visitor.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    return Promise.all((await visitor.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t)));
  };
  const home = (await ld("/?tier=static")).flat();
  ok(home.some((x) => x["@type"] === "LodgingBusiness"), "homepage: LodgingBusiness");
  const res = (await ld("/residences/atelier?tier=static")).flat();
  const rental = res.find((x) => x["@type"] === "VacationRental");
  ok(rental && rental.containsPlace["@type"] === "Accommodation" && res.some((x) => x["@type"] === "BreadcrumbList"), `residence: VacationRental + Accommodation + breadcrumbs (${Object.keys(rental).length} fields)`);
  ok(!JSON.stringify(res).match(/aggregateRating|streetAddress/), "no self-reviews, no street address");

  console.log("Share images, sitemap, robots");
  await visitor.goto(`${BASE}/residences/atelier`, { waitUntil: "domcontentloaded" });
  const og = await visitor.locator('meta[property="og:image"]').getAttribute("content");
  const img = await visitor.request.get(og);
  ok(img.status() === 200 && img.headers()["content-type"] === "image/png" && (await img.body()).length > 20000, "residence share image renders (1200×630 PNG)");
  fs.writeFileSync(`${SHOTS}/p8-og.png`, await img.body());
  const robots = await (await visitor.request.get(`${BASE}/robots.txt`)).text();
  ok(/Disallow: \/admin/.test(robots) && /Sitemap: /.test(robots), "robots.txt keeps private areas out and points to the sitemap");
  let sitemap = await (await visitor.request.get(`${BASE}/sitemap.xml`)).text();
  ok(sitemap.includes("/residences/atelier") && !sitemap.includes("/terms<"), "sitemap: residences in, draft policies out");

  console.log("Lawyer review (owner)");
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  page.on("dialog", (d) => d.accept());
  await signIn(page, "owner@urbannova.test", { owner: true });
  await page.goto(`${BASE}/admin/legal`, { waitUntil: "networkidle" });
  const card = page.locator("details").filter({ hasText: "/terms" });
  await card.locator("summary").click();
  await card.getByRole("button", { name: "Save as reviewed by my lawyer" }).click();
  await toastText(page, /Marked reviewed/);
  await visitor.goto(`${BASE}/terms?tier=static`, { waitUntil: "networkidle" });
  ok(/Last updated/.test(await visitor.locator("main").innerText()) && !/noindex/.test((await robotsMeta()) ?? ""), "reviewed: draft note gone, open to search engines");
  sitemap = await (await visitor.request.get(`${BASE}/sitemap.xml`)).text();
  ok(sitemap.includes("/terms<"), "and listed in the sitemap");
  // Any edit after review puts it back to draft.
  await page.reload({ waitUntil: "networkidle" });
  await card.locator("summary").click();
  const body = card.getByLabel("Text");
  const original = await body.inputValue();
  await body.fill(original + "\n");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await toastText(page, /back to draft/);
  await page.reload({ waitUntil: "networkidle" });
  await card.locator("summary").click();
  await card.getByLabel("Text").fill(original);
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await toastText(page, /back to draft/);
  await page.locator("details").filter({ hasText: "/terms" }).locator("summary").getByText(/^Draft/).waitFor({ timeout: 10000 });
  ok(true, "an edit after review returns the page to draft");

  ok(errors.length === 0, "no page errors or CSP violations " + errors.join(" | "));
  await browser.close();
  console.log("\nAll Phase 8 checks passed.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
