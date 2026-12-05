import * as Sentry from "@sentry/nextjs";
import { commonOptions } from "./config";

/**
 * Called once per server instance from src/instrumentation.ts (Node.js and edge
 * runtimes). Browser reports reach Sentry through src/app/api/monitoring/route.ts,
 * which forwards envelopes for this DSN only.
 */
export function initServerSentry() {
  Sentry.init(commonOptions);
}
