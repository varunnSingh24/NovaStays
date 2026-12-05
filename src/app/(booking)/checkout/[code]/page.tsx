import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadCheckout, type Checkout } from "@/features/booking/checkout";
import { detailsComplete } from "@/features/booking/details";
import { checkoutScriptUrl } from "@/features/payments/gateway";
import { countries } from "@/lib/countries";
import { formatDate, nightsBetween } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";
import { Hairline, Wordmark, cx, stagger } from "@/ui/primitives";
import { CouponForm } from "./coupon-form";
import { Confirming } from "./confirming";
import { Countdown } from "./countdown";
import { GuestDetails } from "./guest-details";
import { PayButton } from "./pay-button";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };
// Live per-visitor data (hold cookie, session): rendered on request.
export const instant = false;

export default async function CheckoutPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const c = await loadCheckout(code);
  if (!c) notFound();
  return <View c={c} />;
}

/** "14:00" → "2 pm" */
function clock(t: string | null | undefined) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

function View({ c }: { c: Checkout }) {
  const nights = nightsBetween(c.checkIn, c.checkOut);
  const again = `/residences/${c.unit.slug}?from=${c.checkIn}&to=${c.checkOut}&guests=${c.guests}`;
  const ready = detailsComplete(c);
  const booked = c.status === "CONFIRMED" || c.status === "CHECKED_IN" || c.status === "COMPLETED";
  const lapsed = !c.live && !c.paymentPending && !c.lateRefund && (c.status === "HELD" || c.status === "EXPIRED");
  const heading = booked ? "You're booked" : c.paymentPending ? "Confirming your payment" : c.lateRefund ? "Your payment is being refunded" : c.live ? "Your stay" : lapsed ? "This hold has ended" : "Your booking";

  return (
    <main className="min-h-dvh pb-24">
      <header className="grid-12 items-baseline border-b border-base-line py-6">
        <Link href="/" className="col-span-6">
          <Wordmark size="sm" />
        </Link>
        <p className="label tabular col-span-6 text-right text-muted">
          Booking <span className="text-text">{c.code}</span>
        </p>
      </header>

      <div className="grid-12 gap-y-12 pt-12">
        <h1 className="display col-span-12 flex items-center gap-5 text-display-lg">
          {booked ? <BookedMark /> : null}
          <span className="m-rise">
            <span>{heading}</span>
          </span>
        </h1>

        {/* Summary: right on desktop, first on phones. */}
        <aside aria-label="Summary" className="col-span-12 lg:order-2 lg:col-span-4 lg:col-start-9">
          <div className="m-enter flex flex-col gap-6 border border-base-line bg-base-raised/60 p-6 lg:sticky lg:top-8" style={stagger(1)}>
            {c.unit.cover ? (
              <div className="m-photo aspect-[3/2] overflow-hidden" style={{ backgroundColor: c.unit.cover.dominantColor ?? undefined, ...stagger(2) }}>
                <NovaImage photo={c.unit.cover} sizes="(min-width: 1024px) 30vw, 100vw" className="h-full w-full" />
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <p className="display text-3xl">{c.unit.name}</p>
              <p className="text-muted">
                {formatDate(c.checkIn, "long")} → {formatDate(c.checkOut, "long")}
              </p>
              <p className="label tabular text-muted">
                {nights} night{nights === 1 ? "" : "s"} · {c.guests} guest{c.guests === 1 ? "" : "s"}
              </p>
            </div>
            {c.live && c.holdExpiresAt && !c.paymentPending ? <Countdown until={c.holdExpiresAt} /> : null}
            <Hairline />
            <dl className="flex flex-col gap-2 text-small">
              {/* Keyed by what the line is, so a line a coupon adds animates in on its own. */}
              {c.lines.map((l, i) => (
                <div key={`${l.kind}-${l.label}`} className={cx("m-enter flex justify-between gap-4", (l.kind === "CGST" || l.kind === "SGST") && "text-muted")} style={stagger(3 + i)}>
                  <dt>{l.label}</dt>
                  <dd className="tabular">{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</dd>
                </div>
              ))}
              <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-base-line pt-3">
                <dt className="label">Total</dt>
                {/* Keyed by the amount: when a coupon changes it, the new figure flips up. */}
                <dd key={c.totalPaise} className="m-flip display text-3xl tabular">
                  {formatINR(c.totalPaise)}
                </dd>
              </div>
            </dl>
            {c.live ? <CouponForm code={c.code} current={c.coupon} /> : null}
            <Hairline />
            <div className="flex flex-col gap-2 text-small text-muted">
              {clock(c.policy?.checkInTime) ? <p>Check-in from {clock(c.policy.checkInTime)} · check-out by {clock(c.policy.checkOutTime)}</p> : null}
              {c.policy?.summary ? <p>{c.policy.summary}</p> : null}
            </div>
          </div>
        </aside>

        <div className="col-span-12 flex flex-col gap-12 lg:order-1 lg:col-span-7">
          {booked ? (
            <section className="m-enter flex flex-col gap-6 border border-base-line p-6" style={stagger(3)} aria-labelledby="done">
              <h2 id="done" className="display text-3xl">
                {c.unit.name} is yours, {formatDate(c.checkIn, "long")} to {formatDate(c.checkOut, "long")}.
              </h2>
              <p className="text-muted">
                A confirmation is on its way{c.guest.email ? <> to <span className="text-text">{c.guest.email}</span></> : null}
                {c.guest.phoneVerified ? " and by WhatsApp" : ""}. Your booking code is <span className="tabular text-text">{c.code}</span>.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link href={`/account/bookings/${c.code}`} className="label bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
                  View your booking
                </Link>
                {c.invoiceNumber ? (
                  <a href={`/account/bookings/${c.code}/invoice`} className="label border border-base-line px-7 py-4 hover:border-text" download>
                    Download invoice
                  </a>
                ) : null}
              </div>
            </section>
          ) : null}

          {c.paymentPending ? (
            <section className="m-enter flex flex-col gap-4 border border-base-line p-6" style={stagger(2)} aria-labelledby="pending">
              <h2 id="pending" className="display text-3xl">
                Payment received
              </h2>
              <span aria-hidden className="m-working" />
              <Confirming />
            </section>
          ) : null}

          {c.lateRefund ? (
            <section className="m-enter flex flex-col gap-6 border border-base-line p-6" style={stagger(2)} aria-labelledby="late">
              <h2 id="late" className="display text-3xl">
                Your payment arrived after the dates were taken
              </h2>
              <p className="text-muted">
                Your 15-minute hold had ended, and someone else booked these dates before the payment reached us. We&rsquo;re refunding the full{" "}
                <span className="tabular text-text">{formatINR(c.lateRefund.amountPaise)}</span> to the account you paid from
                {c.lateRefund.status === "PROCESSED" ? "; it has left us" : ""}. Banks usually take 5–7 working days to show it.
              </p>
              <Link href={`/residences/${c.unit.slug}`} className="label self-start bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
                Look at other dates
              </Link>
            </section>
          ) : null}

          {c.status === "CANCELLED" || c.status === "REFUNDED" ? (
            <section className="m-enter flex flex-col gap-4 border border-base-line p-6" style={stagger(2)} aria-labelledby="cancelled">
              <h2 id="cancelled" className="display text-3xl">
                This booking was cancelled
              </h2>
              <Link href={`/account/bookings/${c.code}`} className="label self-start border border-base-line px-7 py-4 hover:border-text">
                See the refund
              </Link>
            </section>
          ) : null}

          {lapsed ? (
            <section className="m-enter flex flex-col gap-6 border border-base-line p-6" style={stagger(2)} aria-labelledby="ended">
              <h2 id="ended" className="display text-3xl">
                Your 15 minutes ran out
              </h2>
              <p className="text-muted">The dates were released so others could book them. They may still be free: check again and you can pick up where you left off.</p>
              <Link href={again} className="label self-start bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
                Check these dates again
              </Link>
            </section>
          ) : null}

          {c.live && !c.paymentPending ? (
            <>
              <section aria-labelledby="step-details" className="m-enter flex flex-col gap-8" style={stagger(2)}>
                <h2 id="step-details" className="label flex items-baseline gap-3 text-muted">
                  <span className="text-text">1</span> Your details
                  {ready ? <span className="m-pop text-ok">· Done</span> : null}
                </h2>
                <GuestDetails c={c} countries={countries()} />
              </section>

              <section aria-labelledby="step-pay" className="m-enter flex flex-col gap-6" style={stagger(4)}>
                <h2 id="step-pay" className="label flex items-baseline gap-3 text-muted">
                  <span className="text-text">2</span> Pay
                </h2>
                <div className="flex flex-col gap-4 border border-base-line p-6">
                  <p key={c.totalPaise} className="m-flip display text-3xl tabular">
                    {formatINR(c.totalPaise)}
                  </p>
                  <p className="text-muted">
                    {ready
                      ? "Your details are complete. Paying confirms the booking straight away; your dates stay held until the timer runs out."
                      : "Complete your details first."}
                  </p>
                  <PayButton code={c.code} amountLabel={formatINR(c.totalPaise)} scriptUrl={checkoutScriptUrl()} disabled={!ready} />
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}

/** A check mark that draws itself once the stay is booked (globals.css: .m-check). */
function BookedMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="m-check size-[0.8em] shrink-0 text-ok" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx={24} cy={24} r={22} pathLength={1} transform="rotate(-90 24 24)" />
      <path d="M14 24.5l7 7 13-14" pathLength={1} />
    </svg>
  );
}
