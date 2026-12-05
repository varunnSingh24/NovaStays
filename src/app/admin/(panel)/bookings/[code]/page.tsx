import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/features/auth/guards";
import { isBookingCode } from "@/features/booking/codes";
import { DOC_LABEL } from "@/features/booking/details";
import { clock } from "@/features/notifications/templates";
import { bookingForAdmin, type AdminBooking } from "@/features/ops/bookings";
import { countryName } from "@/lib/countries";
import { formatDate, nightsBetween, todayIST, addDays } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { StatusBadge } from "@/ui/admin-kit";
import { cx } from "@/ui/primitives";
import { CancelBooking, FormCNumbers, FormCSubmitted, Notes, RecordPayment, RefundButton, RefundRowActions, ResendButton, StatusActions, ViewDocument } from "./controls";

export const metadata = { title: "Booking" };
export const instant = false;

const SOURCE: Record<string, string> = { DIRECT: "Website", PHONE: "Phone", WALK_IN: "Walk-in", OTHER_MANUAL: "Other", ICAL_IMPORT: "iCal" };
const REASON: Record<string, string> = {
  GUEST_CANCELLATION: "Cancellation",
  LATE_PAYMENT_CONFLICT: "Late payment, dates taken",
  DUPLICATE_PAYMENT: "Second payment",
  AMOUNT_MISMATCH: "Out-of-date amount",
  ADMIN_MANUAL: "Goodwill / correction",
  DEPOSIT_RETURN: "Deposit returned",
};
const dt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function AdminBookingPage({ params }: { params: Promise<{ code: string }> }) {
  const admin = await requireAdmin();
  const { code } = await params;
  if (!isBookingCode(code)) notFound();
  const b = await bookingForAdmin(code);
  if (!b) notFound();
  return <View b={b} isOwner={admin.role === "OWNER"} />;
}

function Section({ id, title, children, className }: { id: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cx("flex flex-col gap-4", className)}>
      <h2 id={id} className="label text-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}

function View({ b, isOwner }: { b: AdminBooking; isOwner: boolean }) {
  const nights = nightsBetween(b.checkInISO, b.checkOutISO);
  const paid = b.paidPaise > 0;
  const live = b.status === "CONFIRMED" || b.status === "CHECKED_IN" || b.status === "COMPLETED";
  const canCheckIn = b.checkInISO <= addDays(todayIST(), 1);
  const g = b.guest;
  return (
    <main className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <Link href="/admin/bookings" className="label text-muted hover:text-text">
          ← Bookings
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={b.status} />
          <span className="label tabular text-muted">
            {b.code} · {SOURCE[b.source]} · made {dt(b.createdAt)}
          </span>
          {b.formCStatus === "PENDING" ? <span className="label border border-accent/60 px-2 py-0.5 text-[0.625rem] text-accent">Form C due {b.formCDue ? dt(b.formCDue) : ""}</span> : null}
        </div>
        <h1 className="display text-display-md">{g.fullName || "Guest not named yet"}</h1>
        <p className="text-muted">
          <Link href={`/admin/properties/${b.unit.id}`} className="text-text hover:text-accent">
            {b.unit.name}
          </Link>{" "}
          · {formatDate(b.checkInISO, "weekday-long")} → {formatDate(b.checkOutISO, "weekday-long")} · {nights} night{nights === 1 ? "" : "s"} · {b.adults} adult{b.adults === 1 ? "" : "s"}
          {b.children ? `, ${b.children} child${b.children === 1 ? "" : "ren"}` : ""}
        </p>
        <div className="flex flex-wrap gap-4">
          <StatusActions code={b.code} status={b.status} canCheckIn={canCheckIn} />
          {b.status === "CONFIRMED" || b.status === "CHECKED_IN" ? <ResendButton code={b.code} /> : null}
          {isOwner && live ? <RefundButton code={b.code} refundablePaise={b.refundablePaise} depositPaise={b.depositPaise} depositReturned={b.depositReturned} /> : null}
          {b.cancel?.ok ? <CancelBooking code={b.code} policyPaise={b.cancel.computation.refundPaise} refundablePaise={b.cancel.refundablePaise} summary={b.cancel.summary} isOwner={isOwner} /> : null}
        </div>
      </header>

      {live && !paid ? <RecordPayment code={b.code} totalLabel={formatINR(b.totalPaise)} /> : null}

      <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-12">
          <Section id="guest" title="Guest">
            <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-6 gap-y-2 [overflow-wrap:anywhere]">
              <dt className="text-muted">Email</dt>
              <dd>{g.email ? <a href={`mailto:${g.email}`} className="hover:text-accent">{g.email}</a> : "—"}</dd>
              <dt className="text-muted">Mobile</dt>
              <dd>
                {g.phone ? <a href={`https://wa.me/${g.phone.replace(/\D/g, "")}`} className="hover:text-accent">{g.phone}</a> : "—"} {g.phoneVerifiedAt ? <span className="text-small text-ok">verified</span> : null}
              </dd>
              <dt className="text-muted">Address</dt>
              <dd>{[g.addressLine, g.city, g.state, g.postalCode, countryName(g.country)].filter(Boolean).join(", ") || "—"}</dd>
              <dt className="text-muted">Nationality</dt>
              <dd>{countryName(g.nationality)}</dd>
              <dt className="text-muted">Arriving</dt>
              <dd>{b.arrivalTime ? `Around ${clock(b.arrivalTime)}` : "Not given"}</dd>
              <dt className="text-muted">Requests</dt>
              <dd className="whitespace-pre-line">{b.specialRequests || "—"}</dd>
            </dl>
          </Section>

          <Section id="docs" title="ID documents">
            {b.documents.length ? (
              <ul className="flex flex-col divide-y divide-base-line border-y border-base-line">
                {b.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-4 py-3">
                    <span>
                      {DOC_LABEL[d.kind]}
                      <span className="block text-small text-muted">
                        {d.purgedAt ? `Deleted ${dt(d.purgedAt)} (retention ended)` : `Deleted automatically after ${dt(d.deleteAfter)}`}
                      </span>
                    </span>
                    {d.purgedAt ? null : <ViewDocument code={b.code} documentId={d.id} label={DOC_LABEL[d.kind].toLowerCase()} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">None uploaded{b.source !== "DIRECT" ? ". Check ID at the door for phone and walk-in bookings." : "."}</p>
            )}
            <p className="text-small text-muted">
              Consent: {b.consents.find((c) => c.purpose === "ID_PROCESSING") ? `given ${dt(b.consents.find((c) => c.purpose === "ID_PROCESSING")!.grantedAt)}` : "not recorded"}
            </p>
          </Section>

          {b.formC || b.formCStatus !== "NOT_REQUIRED" ? (
            <Section id="formc" title="Form C (FRRO)">
              {b.formCStatus === "SUBMITTED" ? (
                <p className="text-ok">
                  Submitted {b.formCSubmittedAt ? dt(b.formCSubmittedAt) : ""} · reference <span className="tabular">{b.formCReference}</span>
                </p>
              ) : (
                <p className="text-accent">Submit on indianfrro.gov.in within 24 hours of arrival{b.formCDue ? `: by ${dt(b.formCDue)}` : ""}.</p>
              )}
              {b.formC ? (
                <dl className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-6 gap-y-2 text-small [overflow-wrap:anywhere]">
                  {(
                    [
                      ["Surname", b.formC.surname],
                      ["Given names", b.formC.givenName],
                      ["Gender", b.formC.gender],
                      ["Date of birth", formatDate(b.formC.dateOfBirth.toISOString().slice(0, 10), "long")],
                      ["Nationality", countryName(b.formC.nationality)],
                      ["Passport issued at", b.formC.passportPlaceIssue],
                      ["Passport issued", formatDate(b.formC.passportIssueDate.toISOString().slice(0, 10), "long")],
                      ["Passport expires", formatDate(b.formC.passportExpiry.toISOString().slice(0, 10), "long")],
                      ["Visa type", b.formC.visaType ?? "—"],
                      ["Visa issued at", b.formC.visaPlaceIssue ?? "—"],
                      ["Visa issued", b.formC.visaIssueDate ? formatDate(b.formC.visaIssueDate.toISOString().slice(0, 10), "long") : "—"],
                      ["Visa expires", b.formC.visaExpiry ? formatDate(b.formC.visaExpiry.toISOString().slice(0, 10), "long") : "—"],
                      ["Arrived in India", formatDate(b.formC.arrivalInIndia.toISOString().slice(0, 10), "long")],
                      ["Arrived from", b.formC.arrivedFrom],
                      ["Port of arrival", b.formC.portOfArrival ?? "—"],
                      ["Next destination", b.formC.nextDestination ?? "—"],
                      ["Purpose", b.formC.purposeOfVisit],
                      ["Home address", b.formC.permanentAddress],
                      ["Contact in India", b.formC.contactInIndia ?? "—"],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted">{k}</dt>
                      <dd className="select-all">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-muted">The guest hasn&rsquo;t filled in the Form C details yet.</p>
              )}
              {b.formC ? <FormCNumbers code={b.code} /> : null}
              {b.formCStatus === "PENDING" ? <FormCSubmitted code={b.code} /> : null}
            </Section>
          ) : null}

          <Section id="messages" title="Messages">
            {b.notifications.length ? (
              <ul className="flex flex-col divide-y divide-base-line border-y border-base-line text-small">
                {b.notifications.map((n) => (
                  <li key={n.id} className="grid grid-cols-[1fr_auto] gap-2 py-3 md:grid-cols-[14rem_1fr_auto]">
                    <span>{n.template.split(":")[0].replace(/_/g, " ")}</span>
                    <span className="text-muted">
                      {n.channel === "EMAIL" ? "Email" : "WhatsApp"} · {n.recipient}
                      {n.status === "QUEUED" ? ` · ${dt(n.sendAfter)}` : n.sentAt ? ` · ${dt(n.sentAt)}` : ""}
                      {n.error && n.status !== "SENT" ? <span className="block text-danger">{n.error}</span> : null}
                    </span>
                    <StatusBadge status={n.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">None.</p>
            )}
          </Section>

          <Section id="notes" title="Notes">
            <Notes code={b.code} initial={b.adminNotes ?? ""} />
          </Section>

          <Section id="history" title="History">
            <ol className="flex flex-col gap-2 text-small">
              <li className="text-muted">
                {dt(b.createdAt)} · {b.source === "DIRECT" ? "Held online" : "Created by an admin"}
              </li>
              {b.confirmedAt ? <li className="text-muted">{dt(b.confirmedAt)} · Confirmed</li> : null}
              {b.history.map((h) => (
                <li key={h.id} className="text-muted">
                  {dt(h.createdAt)} · {h.action.replace(/[._]/g, " ")}
                  {h.actor?.email ? ` · ${h.actor.email}` : " · guest"}
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <aside aria-label="Money" className="flex flex-col gap-8">
          <div className="flex flex-col gap-3 border border-base-line bg-base-raised/60 p-6">
            <dl className="flex flex-col gap-2 text-small">
              {b.lines.map((l, i) => (
                <div key={i} className={cx("flex justify-between gap-4", (l.kind === "CGST" || l.kind === "SGST") && "text-muted")}>
                  <dt>{l.label}</dt>
                  <dd className="tabular">{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</dd>
                </div>
              ))}
              <div className="mt-2 flex items-baseline justify-between border-t border-base-line pt-3">
                <dt className="label">Total</dt>
                <dd className="display text-3xl tabular">{formatINR(b.totalPaise)}</dd>
              </div>
            </dl>
            {b.coupon ? <p className="text-small text-muted">Offer code {b.coupon.code}</p> : null}
            {b.invoice ? (
              <a href={`/account/bookings/${b.code}/invoice`} className="label self-start border border-base-line px-4 py-2 hover:border-text">
                Invoice {b.invoice.number}
              </a>
            ) : null}
          </div>

          <Section id="payments" title="Payments">
            {b.payments.length ? (
              <ul className="flex flex-col gap-3 text-small">
                {b.payments.map((p) => (
                  <li key={p.id} className="flex flex-col gap-1 border-b border-base-line pb-3">
                    <span className="flex items-center justify-between gap-3">
                      <span className="tabular">{formatINR(p.amountPaise)}</span>
                      <StatusBadge status={p.status} />
                    </span>
                    <span className="text-muted">
                      {p.provider === "OFFLINE" ? `Offline · ${p.method ?? ""}${p.reference ? ` · ${p.reference}` : ""}` : `${p.method ?? "Razorpay"} · ${p.razorpayPaymentId ?? p.razorpayOrderId}`}
                      {p.capturedAt ? ` · ${dt(p.capturedAt)}` : ""}
                    </span>
                    {p.failureReason ? <span className="text-danger">{p.failureReason}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">None.</p>
            )}
          </Section>

          <Section id="refunds" title="Refunds">
            {b.refunds.length ? (
              <ul className="flex flex-col gap-3 text-small">
                {b.refunds.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 border-b border-base-line pb-3">
                    <span className="flex items-center justify-between gap-3">
                      <span className="tabular">{formatINR(r.amountPaise)}</span>
                      <StatusBadge status={r.status} />
                    </span>
                    <span className="text-muted">
                      {REASON[r.reason]} · {dt(r.createdAt)}
                      {r.creditNote ? ` · credit note ${r.creditNote.number}` : ""}
                    </span>
                    {r.error && r.status !== "PROCESSED" ? <span className="text-danger">{r.error}</span> : null}
                    {isOwner ? <RefundRowActions code={b.code} refundId={r.id} status={r.status} offline={b.payments.find((p) => p.id === r.paymentId)?.provider === "OFFLINE"} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">None.</p>
            )}
            {b.cancel && !b.cancel.ok ? <p className="text-small text-muted">{String(b.cancel.message)}</p> : null}
            <p className="text-small text-muted">Policy: {b.policy.summary ?? String(b.policy.name)}</p>
          </Section>
        </aside>
      </div>
    </main>
  );
}
