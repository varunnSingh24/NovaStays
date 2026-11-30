import type { NextConfig } from "next";

/**
 * Baseline security headers. A nonce-based CSP lands in Phase 6, when the
 * Razorpay and Turnstile origins are known and testable.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.razorpay.com\")" },
];

const nextConfig: NextConfig = {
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
    ];
  },
};

export default nextConfig;
