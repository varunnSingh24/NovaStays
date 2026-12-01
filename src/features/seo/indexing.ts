/**
 * Whether search engines may index this deployment: only the production site.
 * Vercel preview deployments, and a test site (TEST_SITE=1, or SITE_NOINDEX=1),
 * ask every crawler to stay away.
 */
export function indexable() {
  if (process.env.SITE_NOINDEX === "1" || process.env.TEST_SITE === "1") return false;
  if (process.env.VERCEL_ENV) return process.env.VERCEL_ENV === "production";
  return true;
}
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
