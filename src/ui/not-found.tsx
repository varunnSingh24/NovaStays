import Link from "next/link";
import { Wordmark } from "@/ui/primitives";

/**
 * The 404 message. `withLogo` for the bare page (an unknown address, outside the
 * site's layout); inside the site, the header already carries the logo.
 */
export function NotFoundPage({ withLogo }: { withLogo: boolean }) {
  return (
    <main className="grid-12 min-h-[70dvh] content-center gap-y-10 py-[var(--spacing-margin)]">
      {withLogo ? (
        <Link href="/" className="col-span-12 md:col-span-8 md:col-start-3">
          <Wordmark size="sm" />
        </Link>
      ) : null}
      <div className="col-span-12 flex flex-col gap-6 md:col-span-8 md:col-start-3">
        <p className="label text-muted">404</p>
        <h1 className="display text-display-lg">This page isn&rsquo;t here.</h1>
        <p className="max-w-[50ch] text-muted">The link may be old, or the page may have moved. The residences and their availability are a click away.</p>
        <div className="flex flex-wrap gap-6">
          <Link href="/stay" className="label bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">Check availability</Link>
          <Link href="/" className="label px-2 py-4 text-muted hover:text-text">Home</Link>
        </div>
      </div>
    </main>
  );
}
