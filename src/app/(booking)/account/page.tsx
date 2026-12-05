import type { Metadata } from "next";
import Link from "next/link";
import { myBookings, type MyBooking } from "@/features/account/bookings";
import { signOutGuest } from "@/features/auth/actions";
import { requireGuest } from "@/features/auth/guards";
import { formatDate } from "@/lib/dates";
import { displayPhone } from "@/features/messaging/provider";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";
import { Button, Hairline, SectionLabel, Wordmark, stagger } from "@/ui/primitives";
import { statusLabel } from "./status";

export const metadata: Metadata = { title: "Your stays", robots: { index: false } };
export const instant = false;

export default async function AccountPage() {
  const guest = await requireGuest();
  const { upcoming, past } = await myBookings(guest.id);
  const none = !upcoming.length && !past.length;

  return (
    <main className="grid-12 min-h-dvh content-start gap-y-16 py-[var(--spacing-margin)]">
      <header className="col-span-12 flex items-baseline justify-between">
        <Link href="/">
          <Wordmark size="sm" />
        </Link>
        <form action={signOutGuest}>
          <Button variant="quiet" type="submit">
            Sign out
          </Button>
        </form>
      </header>
      <section className="col-span-12 flex flex-col gap-8 md:col-span-10 md:col-start-2">
        <SectionLabel index={1} className="m-enter">Your stays</SectionLabel>
        <h1 className="display text-display-lg">
          <span className="m-rise">
            <span>{none ? "Nothing booked yet." : upcoming.length ? "Coming up" : "Your stays"}</span>
          </span>
        </h1>
        {none ? (
          <>
            <Hairline />
            <p className="m-enter text-muted" style={stagger(3)}>
              Signed in as <span className="text-text">{guest.email ?? (guest.phone ? displayPhone(guest.phone) : null)}</span>. When you book, your stays, invoices and cancellations are here.{" "}
              <Link href="/stay" className="text-text underline decoration-accent underline-offset-4">
                See the residences
              </Link>
              .
            </p>
          </>
        ) : (
          <>
            {upcoming.length ? <List items={upcoming} from={2} /> : null}
            {past.length ? (
              <>
                <h2 className="label mt-8 text-muted">{upcoming.length ? "Earlier" : "Past and cancelled"}</h2>
                <List items={past} from={upcoming.length + 3} />
              </>
            ) : null}
            <p className="text-small text-muted">Signed in as {guest.email ?? (guest.phone ? displayPhone(guest.phone) : null)}.</p>
          </>
        )}
      </section>
    </main>
  );
}

function List({ items, from }: { items: MyBooking[]; from: number }) {
  return (
    <ul className="flex flex-col divide-y divide-base-line border-y border-base-line">
      {items.map((b, i) => (
        // Rows step in one after another (capped, so a long history isn't slow to appear).
        <li key={b.code} className="m-enter" style={stagger(from + Math.min(i, 6))}>
          <Link href={b.status === "HELD" ? `/checkout/${b.code}` : `/account/bookings/${b.code}`} className="group grid grid-cols-[96px_1fr] items-center gap-6 py-5 sm:grid-cols-[144px_1fr_auto]">
            <div className="aspect-[4/3] overflow-hidden bg-base-raised" style={{ backgroundColor: b.unit.cover?.dominantColor ?? undefined }}>
              {b.unit.cover ? <NovaImage photo={b.unit.cover} sizes="144px" className="h-full w-full transition-transform duration-700 ease-[var(--ease-expo-out)] group-hover:scale-[1.05]" /> : null}
            </div>
            <div className="flex flex-col gap-1">
              <p className="display text-2xl group-hover:text-accent">{b.unit.name}</p>
              <p className="text-muted">
                {formatDate(b.checkIn, "long")} → {formatDate(b.checkOut, "long")} · {b.guests} guest{b.guests === 1 ? "" : "s"}
              </p>
              <p className="label tabular text-muted">
                {b.code} · {statusLabel(b.status)}
              </p>
            </div>
            <p className="tabular hidden text-right transition-transform duration-500 ease-[var(--ease-expo-out)] group-hover:-translate-x-1 sm:block">{formatINR(b.totalPaise)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
