import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadCheckout, type Checkout } from "@/features/booking/checkout";
import { detailsComplete } from "@/features/booking/details";
import { countries } from "@/lib/countries";
import { formatDate, nightsBetween } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";
import { Hairline, Wordmark, cx } from "@/ui/primitives";
import { CouponForm } from "./coupon-form";
import { Countdown } from "./countdown";
import { GuestDetails } from "./guest-details";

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

  return (
    <main className="min-h-dvh pb-24">
      <header className="grid-12 items-baseline border-b border-ink-line py-6">
        <Link href="/" className="col-span-6">
          <Wordmark size="sm" />
        </Link>
        <p className="label tabular col-span-6 text-right text-stone">
          Booking <span className="text-bone">{c.code}</span>
        </p>
      </header>

      <div className="grid-12 gap-y-12 pt-12">
        <h1 className="display col-span-12 text-display-lg">{c.live ? "Your stay" : c.status === "HELD" || c.status === "EXPIRED" ? "This hold has ended" : "Your booking"}</h1>

        {/* Summary: right on desktop, first on phones. */}
        <aside aria-label="Summary" className="col-span-12 lg:order-2 lg:col-span-4 lg:col-start-9">
          <div className="flex flex-col gap-6 border border-ink-line bg-ink-soft/60 p-6 lg:sticky lg:top-8">
            {c.unit.cover ? (
              <div className="aspect-[3/2] overflow-hidden" style={{ backgroundColor: c.unit.cover.dominantColor ?? undefined }}>
                <NovaImage photo={c.unit.cover} sizes="(min-width: 1024px) 30vw, 100vw" className="h-full w-full" />
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <p className="display text-3xl">{c.unit.name}</p>
              <p className="text-stone">
                {formatDate(c.checkIn, "long")} → {formatDate(c.checkOut, "long")}
              </p>
              <p className="label tabular text-stone">
                {nights} night{nights === 1 ? "" : "s"} · {c.guests} guest{c.guests === 1 ? "" : "s"}
              </p>
            </div>
            {c.live && c.holdExpiresAt ? <Countdown until={c.holdExpiresAt} /> : null}
            <Hairline />
            <dl className="flex flex-col gap-2 text-small">
              {c.lines.map((l, i) => (
                <div key={i} className={cx("flex justify-between gap-4", (l.kind === "CGST" || l.kind === "SGST") && "text-stone")}>
                  <dt>{l.label}</dt>
                  <dd className="tabular">{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</dd>
                </div>
              ))}
              <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-ink-line pt-3">
                <dt className="label">Total</dt>
                <dd className="display text-3xl tabular">{formatINR(c.totalPaise)}</dd>
              </div>
            </dl>
            {c.live ? <CouponForm code={c.code} current={c.coupon} /> : null}
            <Hairline />
            <div className="flex flex-col gap-2 text-small text-stone">
              {clock(c.policy?.checkInTime) ? <p>Check-in from {clock(c.policy.checkInTime)} · check-out by {clock(c.policy.checkOutTime)}</p> : null}
              {c.policy?.summary ? <p>{c.policy.summary}</p> : null}
            </div>
          </div>
        </aside>

        <div className="col-span-12 flex flex-col gap-12 lg:order-1 lg:col-span-7">
          {!c.live && (c.status === "HELD" || c.status === "EXPIRED") ? (
            <section className="flex flex-col gap-6 border border-ink-line p-6" aria-labelledby="ended">
              <h2 id="ended" className="display text-3xl">
                Your 15 minutes ran out
              </h2>
              <p className="text-stone">The dates were released so others could book them. They may still be free: check again and you can pick up where you left off.</p>
              <Link href={again} className="label self-start bg-brass px-7 py-4 text-ink hover:bg-bone">
                Check these dates again
              </Link>
            </section>
          ) : null}

          {c.live ? (
            <>
              <section aria-labelledby="step-details" className="flex flex-col gap-8">
                <h2 id="step-details" className="label flex items-baseline gap-3 text-stone">
                  <span className="text-bone">1</span> Your details
                  {ready ? <span className="text-ok">· Done</span> : null}
                </h2>
                <GuestDetails c={c} countries={countries()} />
              </section>

              <section aria-labelledby="step-pay" className="flex flex-col gap-6">
                <h2 id="step-pay" className="label flex items-baseline gap-3 text-stone">
                  <span className="text-bone">2</span> Pay
                </h2>
                <div className="flex flex-col gap-3 border border-ink-line p-6">
                  <p className="display text-3xl tabular">{formatINR(c.totalPaise)}</p>
                  <p className="text-stone">
                    {ready
                      ? "Your details are complete. Payment by UPI, card or netbanking isn't connected yet; your dates stay held until the timer runs out."
                      : "Complete your details first. You'll pay by UPI, card or netbanking."}
                  </p>
                  <button type="button" disabled className="label self-start bg-brass/40 px-7 py-4 text-ink" aria-describedby="pay-note">
                    Pay {formatINR(c.totalPaise)}
                  </button>
                  <p id="pay-note" className="text-small text-stone">Payment isn&rsquo;t connected yet.</p>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
