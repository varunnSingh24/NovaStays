"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportClientError } from "@/features/monitoring/client";
import { Wordmark } from "@/ui/primitives";

/** Something failed while rendering. Nothing about the error is shown, only the reference our logs can be searched by. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  // An error with a digest happened on the server, which has already reported it.
  useEffect(() => {
    if (!digest) reportClientError(error);
  }, [error, digest]);
  return (
    <main className="grid-12 min-h-dvh content-center gap-y-10 py-[var(--spacing-margin)]">
      <Link href="/" className="col-span-12 md:col-span-8 md:col-start-3">
        <Wordmark size="sm" />
      </Link>
      <div className="col-span-12 flex flex-col gap-6 md:col-span-8 md:col-start-3">
        <h1 className="display text-display-lg">Something went wrong on our side.</h1>
        <p className="max-w-[55ch] text-muted">
          Please try again. If you were paying, your payment is safe: you&rsquo;ll get a confirmation by email as soon as it&rsquo;s through, or a full refund.
          {digest ? <span className="mt-2 block text-small">Reference {digest}</span> : null}
        </p>
        <div className="flex flex-wrap gap-6">
          <button type="button" onClick={() => retry()} className="label bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
            Try again
          </button>
          <Link href="/" className="label px-2 py-4 text-muted hover:text-text">Home</Link>
        </div>
      </div>
    </main>
  );
}
