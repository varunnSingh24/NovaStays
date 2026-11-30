/**
 * Phase 3: Admin → Homepage editor and Admin → Reviews, as a MANAGER.
 *   node e2e/admin-d.cjs <shots-dir>
 * Leaves the homepage as it found it (restores the copy and the Dawn slot, then republishes)
 * and deletes its test review.
 */
const { chromium } = require("playwright");
const { BASE, ok, signIn, toastText } = require("./lib.cjs");
const SHOTS = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  // A separate, signed-out visitor for the live homepage (lite tier: no WebGL needed here).
  const visitor = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const liveText = async () => {
    await visitor.goto(BASE + "/?tier=static", { waitUntil: "networkidle" });
    return visitor.locator("main").innerText();
  };

  console.log("Sign in as MANAGER");
  await signIn(page, "manager@urbannova.test");
  ok(true, "manager signed in");

  console.log("Homepage editor");
  await page.goto(BASE + "/admin/homepage", { waitUntil: "networkidle" });
  ok(await page.getByRole("heading", { name: "Homepage", level: 1 }).isVisible(), "editor loads");
  // The test restores the *published* copy at the end, so it must not start on top of someone's drafts.
  if (await page.getByText(/^Unpublished changes:/).count()) throw new Error("The homepage has unpublished drafts. Publish or discard them first, then re-run.");
  const manifesto = page.locator("section[aria-labelledby=ch-MANIFESTO]");
  if (!(await manifesto.locator("#MANIFESTO-lines-0").count())) await manifesto.getByRole("button", { name: "Add a line" }).click();
  const field = manifesto.locator("#MANIFESTO-lines-0");
  const original = await field.inputValue();
  const draft = `Kept like a private home, ${Date.now() % 100000}.`;
  await field.fill(draft);
  await manifesto.getByText(/Draft saved/).waitFor({ timeout: 10000 });
  ok(true, "copy autosaves as a draft");
  await page.getByText(/Unpublished changes: .*Manifesto/).waitFor();
  ok(true, "header lists the chapter with unpublished changes");

  ok(!(await liveText()).includes(draft), "draft is NOT on the live homepage");
  const preview = await ctx.newPage();
  await preview.goto(BASE + "/preview/home?tier=static", { waitUntil: "networkidle" });
  ok((await preview.locator("main").innerText()).includes(draft), "draft IS in the preview");
  await preview.close();

  console.log("Photo slot picker");
  const day = page.locator("section[aria-labelledby=ch-DAY]");
  const dawnWasEmpty = (await day.getByRole("button", { name: /^Choose dawn photo$/ }).count()) > 0;
  await day.getByRole("button", { name: /^(Choose|Change) dawn photo$/ }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.locator('ul button[aria-pressed="false"]').first().click();
  await dialog.getByRole("button", { name: /Use this photo/ }).click();
  await day.getByRole("button", { name: /^Change dawn photo$/ }).waitFor({ timeout: 10000 });
  await day.getByText(/Draft saved/).waitFor({ timeout: 10000 });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText(/Unpublished changes: .*A Day at Urban Nova/).waitFor({ timeout: 10000 });
  await page.locator("section[aria-labelledby=ch-DAY]").getByRole("button", { name: /^Change dawn photo$/ }).waitFor({ timeout: 10000 });
  ok(true, "the chosen photo is saved (survives a reload)");
  ok(true, "choosing a photo makes a photo draft");
  await page.screenshot({ path: SHOTS + "/homepage-editor.png", fullPage: false });

  console.log("Show / hide applies at once");
  const mf = page.locator("section[aria-labelledby=ch-MANIFESTO]").getByRole("switch");
  ok(await mf.isChecked(), "Manifesto is switched on");
  // It only renders publicly once it has real (non-placeholder) lines; remember how it looks now.
  await visitor.goto(BASE + "/?tier=static", { waitUntil: "networkidle" });
  const mfVisible = (await visitor.locator("#manifesto").count()) > 0;
  await mf.click();
  await toastText(page, /Manifesto is hidden/);
  await visitor.goto(BASE + "/?tier=static", { waitUntil: "networkidle" });
  ok(!(await visitor.locator("#manifesto").count()), "hidden chapter is gone from the live page at once");
  await mf.click();
  await toastText(page, /Manifesto is on the homepage/);
  await visitor.goto(BASE + "/?tier=static", { waitUntil: "networkidle" });
  ok(((await visitor.locator("#manifesto").count()) > 0) === mfVisible, "switched back on: the live page is as before");

  console.log("Publish");
  await page.getByRole("button", { name: /^Publish \d+ chapter/ }).click();
  await toastText(page, /Homepage published/);
  ok((await liveText()).includes(draft), "after publishing, the copy is live");
  await page.reload({ waitUntil: "networkidle" });
  ok(await page.getByRole("button", { name: "Nothing to publish" }).isVisible(), "no drafts left");

  console.log("Restore the original copy");
  const field2 = page.locator("section[aria-labelledby=ch-MANIFESTO] #MANIFESTO-lines-0");
  await field2.fill(original);
  await page.locator("section[aria-labelledby=ch-MANIFESTO]").getByText(/Draft saved/).waitFor({ timeout: 10000 });
  if (dawnWasEmpty) {
    const day2 = page.locator("section[aria-labelledby=ch-DAY]");
    await day2.getByRole("button", { name: "Remove photo 1" }).click();
    await day2.getByText(/Draft saved/).waitFor({ timeout: 10000 });
  }
  await page.getByRole("button", { name: /^Publish \d+ chapter/ }).click();
  await toastText(page, /Homepage published/);
  ok(!(await liveText()).includes(draft), "original copy restored");

  console.log("Reviews");
  const gw = page.locator("section[aria-labelledby=ch-GUEST_WORDS]").getByRole("switch");
  const gwWasOn = await gw.isChecked();
  await page.goto(BASE + "/admin/reviews", { waitUntil: "networkidle" });
  if (!gwWasOn) {
    ok(await page.getByText(/Guest Words chapter is switched off/).isVisible(), "Reviews warns that Guest Words is switched off");
    await page.goto(BASE + "/admin/homepage", { waitUntil: "networkidle" });
    await page.locator("section[aria-labelledby=ch-GUEST_WORDS]").getByRole("switch").click();
    await toastText(page, /Guest Words is on the homepage/);
    await page.goto(BASE + "/admin/reviews", { waitUntil: "networkidle" });
  }
  const hadGuestWords = (await visitor.goto(BASE + "/?tier=static", { waitUntil: "networkidle" }), await visitor.locator("#guest-words").count()) > 0;
  await page.getByRole("button", { name: "Add a review" }).click();
  const form = page.locator("dialog[open]");
  const quote = `E2E test review ${Date.now() % 100000}: quiet rooms, good light.`;
  await form.getByLabel("The guest's words").fill(quote);
  await form.getByLabel("Name, as the guest gave it").fill("Test G.");
  ok(await form.getByRole("button", { name: "Add review" }).isDisabled(), "can't add without confirming it's a real review");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Add review" }).click();
  await toastText(page, /Review added/);
  ok(!(await liveText()).includes(quote), "a new review is not published");
  const row = page.locator("article").filter({ hasText: quote });
  await row.getByRole("button", { name: "Publish" }).click();
  await toastText(page, /Review published/);
  ok((await liveText()).includes(quote), "published review appears in Guest Words");
  await page.screenshot({ path: SHOTS + "/reviews.png" });
  await row.getByRole("button", { name: "Delete" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Delete" }).click();
  await toastText(page, /Review deleted/);
  const after = await liveText();
  ok(!after.includes(quote), "deleted review is gone");
  if (!hadGuestWords) ok(!(await visitor.locator("#guest-words").count()), "with no published reviews, Guest Words is hidden again");
  if (!gwWasOn) {
    await page.goto(BASE + "/admin/homepage", { waitUntil: "networkidle" });
    await page.locator("section[aria-labelledby=ch-GUEST_WORDS]").getByRole("switch").click();
    await toastText(page, /Guest Words is hidden/);
    ok(true, "Guest Words switched back off");
  }

  await browser.close();
  console.log("\nAll Phase 3 admin checks passed.");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
