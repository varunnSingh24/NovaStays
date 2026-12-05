/**
 * Relay for error reports from browsers (see src/features/monitoring/client.ts).
 * Forwards Sentry envelopes for this site's own DSN only, and never the request
 * headers (so no cookies). Without a DSN it forwards nothing.
 */
export { POST } from "@sentry/nextjs/tunnel";
