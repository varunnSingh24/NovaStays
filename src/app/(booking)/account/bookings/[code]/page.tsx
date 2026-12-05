import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { myBooking, type MyBookingDetail } from "@/features/account/bookings";
import { getSessionUser } from "@/features/auth/guards";
import { isBookingCode } from "@/features/booking/codes";
import { clock } from "@/features/notifications/templates";
import { formatDate, nightsBetween } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { NovaImage } from "@/ui/nova-image";
import { Hairline, Wordmark, cx, stagger } from "@/ui/primitives";
import { statusLabel } from "../../status";
import { CancelForm } from "./cancel-form";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };
export const instant = false;

const REFUND_REASON = {
  GUEST_CANCELLATION: "Cancellation",
  LATE_PAYMENT_CONFLICT: "Payment arrived after the dates were taken",
  DUPLICATE_PAYMENT: "Second payment for the same booking",
  AMOUNT_MISMATCH: "Payment for an out-of-date amount",
  ADMIN_MANUAL: "Refund",
  DEPOSIT_RETURN: "Deposit returned",
} as const;
const REFUND_STATUS = { PENDING: "On its way", PROCESSED: "Sent to your bank", FAILED: "Delayed: we're on it" } as const;

export default async function BookingPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isBookingCode(code)) notFound();
  const user = await getSessionUser();
  if (!user) redirect(`/account/login?next=/account/bookings/${code}`);
  const b = await myBooking(user.id, code);
  if (!b) notFound();
  return <View b={b} />;
}

function View({ b }: { b: MyBookingDetail }) {
  const nights = nightsBetween(b.checkIn, b.checkOut);
  const again = `/residences/${b.unit.slug}?guests=${b.guests}`;
  const cancelled = b.status === "CANCELLED" || b.status === "REFUNDED" || b.status === "EXPIRED";
  return (
    <main className="min-h-dvh pb-24">
      <header className="grid-12 items-baseline border-b border-base-line py-6">
        <Link href="/" className="col-span-6">
          <Wordmark size="sm" />
        </Link>
        <Link href="/account" className="label col-span-6 text-right text-muted hover:text-text">
          ← Your stays
        </Link>
      </header>

      <div className="grid-12 gap-y-12 pt-12">
        <div className="col-span-12 flex flex-col gap-3">
          <p className={cx("m-enter label tabular", cancelled ? "text-danger" : "text-ok")}>
            {b.code} · {statusLabel(b.status)}
          </p>
          <h1 className="display text-display-lg">
            <span className="m-rise">
              <span>{b.unit.name}</span>
            </span>
          </h1>
          <p className="m-enter text-muted" style={stagger(2)}>
            {formatDate(b.checkIn, "weekday-long")} → {formatDate(b.checkOut, "weekday-long")} · {nights} night{nights === 1 ? "" : "s"} · {b.guests} guest{b.guests === 1 ? "" : "s"}
          </p>
        </div>

        <aside aria-label="Payment" className="col-span-12 lg:order-2 lg:col-span-4 lg:col-start-9">
          <div className="m-enter flex flex-col gap-5 border border-base-line bg-base-raised/60 p-6" style={stagger(2)}>
            {b.unit.cover ? (
              <div className="m-photo aspect-[3/2] overflow-hidden" style={{ backgroundColor: b.unit.cover.dominantColor ?? undefined, ...stagger(3) }}>
                <NovaImage photo={b.unit.cover} sizes="(min-width: 1024px) 30vw, 100vw" className="h-full w-full" />
              </div>
            ) : null}
            <dl className="flex flex-col gap-2 text-small">
              {b.lines.map((l, i) => (
                <div key={i} className={cx("flex justify-between gap-4", (l.kind === "CGST" || l.kind === "SGST") && "text-muted")}>
                  <dt>{l.label}</dt>
                  <dd className="tabular">{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</dd>
                </div>
              ))}
              <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-base-line pt-3">
                <dt className="label">Paid</dt>
                <dd className="display text-3xl tabular">{formatINR(b.totalPaise)}</dd>
              </div>
            </dl>
            {b.payments.map((p) => (
              <p key={p.razorpayPaymentId} className="text-small text-muted">
                {p.method ? `${p.method.toUpperCase()} · ` : ""}
                {p.capturedAt ? formatDate(p.capturedAt.toISOString().slice(0, 10), "long") : ""} · ref {p.razorpayPaymentId}
              </p>
            ))}
            {b.invoice ? (
              <a href={`/account/bookings/${b.code}/invoice`} download className="label self-start border border-base-line px-5 py-3 hover:border-text">
                Download invoice {b.invoice.number}
              </a>
            ) : null}
          </div>
        </aside>

        <div className="col-span-12 flex flex-col gap-12 lg:order-1 lg:col-span-7">
          {!cancelled ? (
            <section aria-labelledby="arrival" className="m-enter flex flex-col gap-4" style={stagger(3)}>
              <h2 id="arrival" className="label text-muted">
                Arrival
              </h2>
              <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-6 gap-y-3 [overflow-wrap:anywhere]">
                <dt className="text-muted">Check-in</dt>
                <dd>From {clock(b.policy.checkInTime)}, {formatDate(b.checkIn, "weekday-long")}</dd>
                <dt className="text-muted">Check-out</dt>
                <dd>By {clock(b.policy.checkOutTime)}, {formatDate(b.checkOut, "weekday-long")}</dd>
                {b.arrivalTime ? (
                  <>
                    <dt className="text-muted">You arrive</dt>
                    <dd>Around {clock(b.arrivalTime)}</dd>
                  </>
                ) : null}
                {b.unit.address ? (
                  <>
                    <dt className="text-muted">Address</dt>
                    <dd>{b.unit.address}</dd>
                  </>
                ) : null}
              </dl>
            </section>
          ) : null}

          {b.refunds.length ? (
            <section aria-labelledby="refunds" className="m-enter flex flex-col gap-4" style={stagger(4)}>
              <h2 id="refunds" className="label text-muted">
                Refunds
              </h2>
              <ul className="flex flex-col divide-y divide-base-line border-y border-base-line">
                {b.refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
                    <span>
                      {REFUND_REASON[r.reason]}
                      <span className="block text-small text-muted">
                        {REFUND_STATUS[r.status]}
                        {r.processedAt ? ` · ${formatDate(r.processedAt.toISOString().slice(0, 10), "long")}` : ""}
                        {r.status === "PROCESSED" ? ". Banks usually take 5–7 working days to show it." : ""}
                      </span>
                    </span>
                    <span className="display text-2xl tabular">{formatINR(r.amountPaise)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="policy" className="m-enter flex flex-col gap-4" style={stagger(5)}>
            <h2 id="policy" className="label text-muted">
              {b.status === "EXPIRED" ? "Not booked" : cancelled ? "Cancelled" : "Cancelling"}
            </h2>
            {b.status === "EXPIRED" ? <p className="text-muted">Your payment reached us after the hold ended and the dates had been booked by someone else, so it was refunded in full.</p> : null}
            {b.policy.summary ? <p className="text-muted">Policy for this booking: {b.policy.summary}</p> : null}
            {b.cancel?.ok ? (
              <>
                <p>
                  Cancel now and you get back <span className="tabular text-text">{formatINR(b.cancel.computation.refundPaise)}</span>. {b.cancel.summary}
                </p>
                <CancelForm code={b.code} refundLabel={formatINR(b.cancel.computation.refundPaise)} summary={b.cancel.summary} />
              </>
            ) : b.cancel && !b.cancel.ok ? (
              <p className="text-muted">{b.cancel.message}</p>
            ) : cancelled && b.cancelledAt ? (
              <p className="text-muted">Cancelled on {formatDate(b.cancelledAt.toISOString().slice(0, 10), "long")}. The dates went back on sale.</p>
            ) : null}
          </section>

          <Hairline />
          <Link href={again} className="label self-start bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
            Book {b.unit.name} again
          </Link>
        </div>
      </div>
    </main>
  );
}
