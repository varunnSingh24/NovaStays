import { Hairline, Wordmark } from "@/ui/primitives";

/**
 * Holding page until Phase 3 replaces it with the homepage chapters.
 */
export default function Home() {
  return (
    <main className="grid-12 min-h-dvh content-between py-[var(--spacing-margin)]">
      <header className="col-span-12 flex items-baseline justify-between">
        <Wordmark size="sm" />
        <p className="label text-stone">Opening soon</p>
      </header>

      <h1 className="display col-span-12 text-display-hero md:col-span-10">
        Not a rental.
        <br />
        <span className="italic text-stone">A residence.</span>
      </h1>

      <footer className="col-span-12 flex flex-col gap-6">
        <Hairline />
        <p className="prose-body text-stone">A private collection of eleven residences, booked directly.</p>
      </footer>
    </main>
  );
}
