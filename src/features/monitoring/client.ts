/**
 * Browser error alerts, loaded only when there's something to report.
 *
 * The Sentry browser SDK (./browser-sdk.ts) is about 30 kB compressed; most visitors never hit an
 * error, so they never download it. Until the first error, two tiny listeners
 * wait. The first error loads the SDK (its own chunk), sends what was queued,
 * and from then on the SDK's own handlers take over.
 *
 * Errors caught by an error boundary (src/app/error.tsx) never reach those
 * listeners, so the boundary calls reportClientError() itself.
 */
// Read directly (not via ./config) so this file, which every page loads, stays tiny.
const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

let sdk: { captureException: (e: unknown) => unknown } | null = null;
let loading: Promise<void> | null = null;
const queue: unknown[] = [];
const MAX_QUEUED = 10;

function load() {
  loading ??= import("./browser-sdk")
    .then(({ start }) => {
      const S = start();
      sdk = S;
      stopListening(); // the SDK's own global handlers report from here on
      for (const e of queue.splice(0)) S.captureException(e);
    })
    .catch(() => {
      // The chunk itself failed to load (offline, deploy in progress): nothing more to do.
    });
}

export function reportClientError(error: unknown) {
  if (!SENTRY_DSN || typeof window === "undefined") return;
  if (sdk) return void sdk.captureException(error);
  if (queue.length < MAX_QUEUED) queue.push(error);
  load();
}

const onError = (e: ErrorEvent) => {
  // Cross-origin scripts report only "Script error." with no details: skip those.
  if (e.filename && !e.filename.startsWith(window.location.origin)) return;
  reportClientError(e.error ?? e.message);
};
const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason);

function stopListening() {
  window.removeEventListener("error", onError);
  window.removeEventListener("unhandledrejection", onRejection);
}

export function listenForErrors() {
  if (!SENTRY_DSN || typeof window === "undefined") return;
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
}
