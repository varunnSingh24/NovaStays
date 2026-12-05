import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { applyEnvAliases } from "./src/lib/env-aliases";

// Vercel's Supabase integration names → the site's names (build time, so browser code gets them too).
applyEnvAliases();

/**
 * Content Security Policy. Not nonce-based on purpose: nonces force every
 * page to render per request, which would give up the static shells (Cache
 * Components / partial prerendering) the LCP budget depends on (see
 * node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 * Scripts are limited to this origin plus Razorpay Checkout and Turnstile;
 * inline scripts are Next's own bootstrap. Everything else is locked down:
 * no plugins, no <base> hijacking, no framing of this site, forms post here only.
 */
const isDev = process.env.NODE_ENV !== "production";
const origin = (u: string | undefined) => {
  try {
    return u ? new URL(u).origin : null;
  } catch {
    return null;
  }
};
const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
// The local stand-in gateway in development; Razorpay's own script otherwise.
const checkoutScript = origin(process.env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL);
const join = (...xs: (string | null | false)[]) => xs.filter(Boolean).join(" ");
const csp = [
  "default-src 'self'",
  `script-src ${join("'self'", "'unsafe-inline'", isDev && "'unsafe-eval'", "https://checkout.razorpay.com", "https://challenges.cloudflare.com", checkoutScript)}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${join("'self'", "data:", "blob:", supabase, "https://*.razorpay.com")}`,
  "font-src 'self' data:",
  `connect-src ${join("'self'", isDev && "ws:", supabase, "https://*.razorpay.com", "https://challenges.cloudflare.com", checkoutScript)}`,
  `media-src ${join("'self'", "blob:", supabase)}`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.razorpay.com\")" },
];

const nextConfig: NextConfig = {
  // Inlined into browser code, from whichever name was set (see src/lib/env-aliases.ts).
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    // Which site an error report came from, so alerts can be limited to the live one.
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: process.env.TEST_SITE === "1" ? "test-site" : (process.env.VERCEL_ENV ?? "development"),
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Floor-plan SVGs (≤ 2 MB) go through a Server Action. Photos never do:
    // they upload straight to storage.
    serverActions: { bodySizeLimit: "2.5mb" },
    // Styles arrive with the HTML (no render-blocking stylesheet request).
    // Tailwind keeps the CSS small (~12 kB gzipped); most visitors are first-time.
    inlineCss: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // Test sites and Vercel previews: nothing is indexed (see src/features/seo/indexing.ts).
      ...(process.env.SITE_NOINDEX === "1" || process.env.TEST_SITE === "1" || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }] : []),
    ];
  },
};

/**
 * Error alerts (src/features/monitoring). With SENTRY_AUTH_TOKEN, SENTRY_ORG and
 * SENTRY_PROJECT set, the build uploads source maps so reports show the real
 * code, then deletes them so they are never served. Without them, no source
 * maps are made at all. Nothing is sent to Sentry about the build itself.
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // Without a token there's nothing to upload, so no source maps and no debug IDs
  // stamped into every chunk (about 3 kB on every page).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  // Keep page code lean: no route list or release name in the browser bundles
  // (the server knows the release; browser reports are grouped by stack trace).
  routeManifestInjection: false,
  release: { inject: false },
  // The site has its own relay at /api/monitoring; don't generate another one on Vercel.
  tunnelRoute: false,
  suppressOnRouterTransitionStartWarning: true,
});
