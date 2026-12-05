/**
 * Runs before the app becomes interactive. Only installs two small error
 * listeners (when a Sentry DSN is set); the SDK itself loads on the first error.
 * See src/features/monitoring/client.ts.
 */
import { listenForErrors } from "@/features/monitoring/client";

try {
  listenForErrors();
} catch {
  // Monitoring must never break the page.
}
