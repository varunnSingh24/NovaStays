import type { Instrumentation } from "next";

/**
 * Server-side error alerts (see src/features/monitoring). Off, and nothing
 * loaded, unless NEXT_PUBLIC_SENTRY_DSN is set.
 */
export async function register() {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  const { initServerSentry } = await import("./features/monitoring/server-init");
  initServerSentry();
}

/** Every error Next.js catches while rendering a page, in a Route Handler, a Server Action or the proxy. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(error, request, context);
};
