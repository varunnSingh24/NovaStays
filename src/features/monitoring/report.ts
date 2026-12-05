import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";

/**
 * For errors the site catches and carries on from (a failed payment call, an
 * admin action that went wrong, a background job that gave up): log it as
 * before, and send it to Sentry so the owner gets an alert. A no-op for Sentry
 * when no DSN is set.
 *
 * `where` becomes a searchable tag ("payments.order", "jobs", …). `extra` is
 * scrubbed of personal details before it leaves (see ./scrub.ts).
 */
export function reportError(error: unknown, where: string, extra?: Record<string, unknown>, opts: { fingerprint?: string[] } = {}) {
  console.error(`[${where}]`, error, extra ?? "");
  if (!Sentry.getClient()) return;
  Sentry.withScope((scope) => {
    scope.setTag("where", where);
    if (extra) scope.setExtras(extra);
    // Groups reports into one Sentry issue (and one alert) per kind, e.g. per job type.
    if (opts.fingerprint) scope.setFingerprint(opts.fingerprint);
    if (error instanceof Error) Sentry.captureException(error);
    else Sentry.captureMessage(typeof error === "string" ? error : `${where}: ${JSON.stringify(error)}`, "error");
  });
  // On Vercel the function can be frozen as soon as the response is sent:
  // keep it alive until the report is out.
  try {
    after(() => Sentry.flush(2000));
  } catch {
    void Sentry.flush(2000); // outside a request (a script): just send it
  }
}
