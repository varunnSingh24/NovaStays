/**
 * Before deploying: which settings are missing or malformed? Prints
 * variable names only, never values.
 *   npx tsx --conditions=react-server scripts/check-env.ts          (reads .env / .env.local)
 *   vercel env pull .env.production.local && npx tsx --conditions=react-server scripts/check-env.ts
 */
import "./load-env";
import { configStatus } from "../src/features/ops/health";

const status = configStatus();
let bad = 0;
for (const [group, s] of Object.entries(status)) {
  if (s.ok) console.log(`  ✓ ${group}`);
  else {
    bad++;
    console.log(`  ✗ ${group}: ${s.problems.join(", ")}`);
  }
}
const prod = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
const warn = (cond: boolean, msg: string) => cond && console.log(`  ! ${msg}`);
warn(process.env.EMAIL_PROVIDER !== "resend", "EMAIL_PROVIDER isn't resend: emails won't reach guests (fine on a test site with TEST_SITE=1)");
warn((process.env.MESSAGING_PROVIDER ?? "console") !== "meta", "MESSAGING_PROVIDER isn't meta: WhatsApp messages won't be sent (fine on a test site)");
warn(Boolean(process.env.RAZORPAY_API_BASE || process.env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL), "RAZORPAY_API_BASE / NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL are set: they point payments at the local stand-in. Remove them for a real deployment");
warn(prod && /rzp_test_/.test(process.env.RAZORPAY_KEY_ID ?? "") && process.env.TEST_SITE !== "1", "Razorpay test keys on what looks like the real site");
warn(prod && /rzp_live_/.test(process.env.RAZORPAY_KEY_ID ?? "") && process.env.TEST_SITE === "1", "Live Razorpay keys on a test site");
warn(!process.env.TURNSTILE_SECRET_KEY, "TURNSTILE_SECRET_KEY not set: Reserve has no bot check");
warn(!process.env.NEXT_PUBLIC_SENTRY_DSN, "NEXT_PUBLIC_SENTRY_DSN not set: no error alerts (optional; see docs/DEPLOY.md → Error alerts)");
warn(Boolean(process.env.SENTRY_AUTH_TOKEN) !== Boolean(process.env.SENTRY_ORG && process.env.SENTRY_PROJECT), "SENTRY_AUTH_TOKEN needs SENTRY_ORG and SENTRY_PROJECT (and the other way round) for readable stack traces");
warn(!process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://"), "NEXT_PUBLIC_SITE_URL isn't https:// (links in emails will be wrong outside local development)");
console.log(bad ? `\n${bad} group${bad === 1 ? "" : "s"} incomplete. See .env.example.` : "\nAll settings present.");
process.exit(bad ? 1 : 0);
