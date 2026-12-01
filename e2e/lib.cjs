const { createHmac } = require("node:crypto");
const BASE = process.env.E2E_BASE || "http://localhost:3000";
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("  ✓ " + m); };
function totp(s) { const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let b = ""; for (const c of s.replace(/=+$/, "")) b += a.indexOf(c).toString(2).padStart(5, "0");
  const k = Buffer.from(b.match(/.{8}/g).map((x) => parseInt(x, 2))); const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", k).update(c).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); }
async function emailCode(to, after) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch("http://localhost:8025/api/v1/messages")).json();
    const m = list.messages.find((x) => x.To.some((t) => t.Address === to) && new Date(x.Created) > after);
    if (m) { const full = await (await fetch(`http://localhost:8025/api/v1/message/${m.ID}`)).json(); return full.HTML.match(/id="otp">(\d+)</)[1]; }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email for " + to);
}
let secret = null;
async function signIn(page, email, { owner = false } = {}) {
  await page.goto(BASE + "/admin/login", { waitUntil: "networkidle" });
  const t = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("Code").waitFor();
  await page.getByLabel("Code").fill(await emailCode(email, t));
  await page.getByRole("button", { name: "Continue" }).click();
  if (owner) {
    await page.waitForURL(/\/admin\/mfa/);
    await page.getByLabel("Code").waitFor();
    if (await page.locator("form code").count()) secret = (await page.locator("form code").innerText()).trim();
    await page.getByLabel("Code").fill(totp(secret));
    await page.getByRole("button", { name: /Turn on verification|Verify/ }).click();
  }
  await page.waitForURL(BASE + "/admin");
}
const toastText = (page, re) => page.locator("[data-sonner-toast]").filter({ hasText: re }).first().waitFor({ timeout: 15000 });
module.exports = { BASE, ok, totp, signIn, toastText, getSecret: () => secret, setSecret: (s) => (secret = s) };
