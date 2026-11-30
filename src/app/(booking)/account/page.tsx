import type { Metadata } from "next";
import Link from "next/link";
import { signOutGuest } from "@/features/auth/actions";
import { requireGuest } from "@/features/auth/guards";
import { Button, Hairline, SectionLabel, Wordmark } from "@/ui/primitives";

export const metadata: Metadata = { title: "Your stays", robots: { index: false } };
export const instant = false;

export default async function AccountPage() {
  const guest = await requireGuest();

  return (
    <main className="grid-12 min-h-dvh content-start gap-y-16 py-[var(--spacing-margin)]">
      <header className="col-span-12 flex items-baseline justify-between">
        <Link href="/" aria-label="Urban Nova Stays, home">
          <Wordmark size="sm" />
        </Link>
        <form action={signOutGuest}>
          <Button variant="quiet" type="submit">
            Sign out
          </Button>
        </form>
      </header>
      <section className="col-span-12 flex flex-col gap-8 md:col-span-8 md:col-start-2">
        <SectionLabel index={1}>Your stays</SectionLabel>
        <h1 className="display text-display-lg">Nothing booked yet.</h1>
        <Hairline />
        <p className="text-stone">
          Signed in as <span className="text-bone">{guest.email ?? guest.phone}</span>. Bookings, invoices and
          cancellations will appear here.
        </p>
      </section>
    </main>
  );
}
