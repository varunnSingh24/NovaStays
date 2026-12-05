/**
 * The Sentry browser SDK, set up for this site. Only ever loaded on demand, by
 * ./client.ts, after the first error on a page. Named imports, so the chunk
 * holds error reporting only (no tracing, replay or feedback widget).
 */
import { captureException, dedupeIntegration, functionToStringIntegration, globalHandlersIntegration, httpContextIntegration, eventFiltersIntegration, init, linkedErrorsIntegration } from "@sentry/browser";
import { commonOptions, TUNNEL_PATH } from "./config";

export function start() {
  init({
    ...commonOptions,
    tunnel: TUNNEL_PATH,
    // Only errors from this site's own scripts (not Razorpay's, Turnstile's or a browser extension's).
    allowUrls: [window.location.origin],
    defaultIntegrations: false,
    integrations: [eventFiltersIntegration(), functionToStringIntegration(), globalHandlersIntegration(), linkedErrorsIntegration(), dedupeIntegration(), httpContextIntegration()],
  });
  return { captureException };
}
