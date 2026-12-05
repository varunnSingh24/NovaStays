/**
 * Error alerts (Sentry). Off unless NEXT_PUBLIC_SENTRY_DSN is set: local
 * development and CI send nothing. The DSN only says where reports go; it's
 * public by design (every browser that reports an error sees it).
 *
 * Shared by the server, edge and browser setups.
 */
import { scrubEvent } from "./scrub";

export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

/** Browser reports go through the site itself (no third-party host for ad-blockers or the CSP to stop). */
export const TUNNEL_PATH = "/api/monitoring";

/**
 * "production", "test-site", "preview" or "development", so alerts can be
 * limited to the live site. Worked out at build time (next.config.ts) so the
 * browser knows it too.
 */
export const SENTRY_ENVIRONMENT = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development";

/** Errors that are noise, not bugs: browser quirks, extensions, a visitor's dropped connection. */
export const IGNORE_ERRORS: (string | RegExp)[] = [
  /^ResizeObserver loop/,
  /^Script error\.?$/,
  "Non-Error promise rejection captured",
  /^AbortError/,
  "The operation was aborted",
  /^NetworkError when attempting to fetch resource/,
  /^Failed to fetch$/,
  /^Load failed$/,
];

export const commonOptions = {
  dsn: SENTRY_DSN,
  environment: SENTRY_ENVIRONMENT,
  // Who the visitor is never goes to Sentry: no IP address, cookies or request bodies.
  sendDefaultPii: false,
  // Errors only. No performance tracing, no session replay.
  tracesSampleRate: 0,
  ignoreErrors: IGNORE_ERRORS,
  beforeSend: <E extends object>(event: E) => scrubEvent(event as Parameters<typeof scrubEvent>[0]) as E,
  beforeBreadcrumb: <B extends { category?: string; message?: string }>(b: B) => (b.category === "console" ? null : b),
};
