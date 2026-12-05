import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { clock } from "@/features/notifications/templates";
import { overview } from "@/features/ops/overview";
import { formatDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { Hairline, SectionLabel } from "@/ui/primitives";
import { describePlaceholders } from "@/features/units/needs-info";

export const metadata = { title: "Overview" };
// Admin views block on the server (see layout).
export const instant = false;

type Guest = Awaited<ReturnType<typeof overview>>["upcoming"][number];

function Guests({ list, empty, time }: { list: Guest[]; empty: string; time?: boolean }) {
  return (
    list.length ? (
      <ul className="flex flex-col divide-y divide-base-line">
        {list.map((b) => (
          <li key={b.code} className="py-3">
            <Link href={`/admin/bookings/${b.code}`} className="flex flex-wrap items-baseline justify-between gap-2 hover:text-accent">
              <span>{b.guest.fullName || b.code}</span>
              <span className="text-small text-muted">
                {b.unit.name}
                {time && b.arrivalTime ? ` · ~${clock(b.arrivalTime)}` : ""} · {b.adults + b.children} guests
              </span>
            </Link>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-muted">{empty}</p>
    )
  );
}

export default async function AdminOverview() {
  await requireAdmin(); // pages guard themselves too: layouts aren't a security boundary

  const [o, units, settings] = await Promise.all([
    overview(),
    db.unit.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
      select: { id: true, number: true, name: true, type: true, status: true, placeholderFields: true },
    }),
    db.settings.findUnique({ where: { id: 1 }, select: { placeholderFields: true } }),
  ]);
  const unitsNeedingInfo = units.filter((u) => u.placeholderFields.length > 0).length;
  const attention = [
    ...o.formC.map((b) => ({ href: `/admin/bookings/${b.code}`, text: `Form C due for ${b.guest.fullName || b.code} (arrives ${formatDate(b.checkIn.toISOString().slice(0, 10))})` })),
    ...o.failedRefunds.map((r) => ({ href: `/admin/bookings/${r.booking.code}`, text: `Refund of ${formatINR(r.amountPaise)} failed on ${r.booking.code}${r.error ? `: ${r.error}` : ""}` })),
    ...o.pendingOffline.map((r) => ({ href: `/admin/bookings/${r.booking.code}`, text: `Refund ${formatINR(r.amountPaise)} to the guest of ${r.booking.code} yourself, then mark it done` })),
    ...o.unpaid.map((b) => ({ href: `/admin/bookings/${b.code}`, text: `${b.guest.fullName || b.code} hasn't paid ${formatINR(b.totalPaise)} yet` })),
    ...o.icalErrors.map((f) => ({ href: "/admin/calendar", text: `${f.unit.name} calendar sync: ${f.lastError}` })),
    ...(o.legalDrafts ? [{ href: "/admin/legal", text: `${o.legalDrafts} legal page${o.legalDrafts === 1 ? " is a draft" : "s are drafts"}: have your lawyer review ${o.legalDrafts === 1 ? "it" : "them"} before opening` }] : []),
    ...(o.failedMessages ? [{ href: "/admin/bookings", text: `${o.failedMessages} message${o.failedMessages === 1 ? "" : "s"} couldn't be sent this week (see the booking)` }] : []),
  ];

  return (
    <main className="flex flex-col gap-16 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <SectionLabel index={0}>Overview</SectionLabel>
        <h1 className="display text-display-lg">
          {units.length} residences.
          <br />
          <span className="text-muted">
            {unitsNeedingInfo === 0 ? "All details in." : `${unitsNeedingInfo} need details.`}
          </span>
        </h1>
      </header>

      <section aria-labelledby="today" className="grid gap-10 md:grid-cols-3">
        <h2 id="today" className="sr-only">
          Today
        </h2>
        <div className="flex flex-col gap-3">
          <p className="label text-muted">Arriving today</p>
          <Guests list={o.arrivals} empty="No one." time />
        </div>
        <div className="flex flex-col gap-3">
          <p className="label text-muted">Leaving today</p>
          <Guests list={o.departures} empty="No one." />
        </div>
        <div className="flex flex-col gap-3">
          <p className="label text-muted">Next 7 days · {o.inHouse} staying now</p>
          <Guests list={o.upcoming} empty="Nothing booked yet." />
        </div>
      </section>

      {attention.length ? (
        <section aria-labelledby="attention" className="flex flex-col gap-4 border-l border-danger pl-6">
          <h2 id="attention" className="label text-danger">
            Needs you
          </h2>
          <ul className="flex flex-col gap-2">
            {attention.map((a, i) => (
              <li key={i}>
                <Link href={a.href} className="hover:text-accent">
                  {a.text}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {settings && settings.placeholderFields.length > 0 ? (
        <section className="flex flex-col gap-4 border-l border-accent pl-6" aria-labelledby="biz">
          <h2 id="biz" className="label text-accent">
            Business settings · needs info
          </h2>
          <p className="text-muted">{describePlaceholders(settings.placeholderFields).join(" · ")}</p>
          <Link href="/admin/settings" className="label self-start text-accent hover:text-text">
            Fill them in under Settings
          </Link>
        </section>
      ) : null}

      <section aria-labelledby="units" className="flex flex-col">
        <h2 id="units" className="label pb-4 text-muted">
          Residences
        </h2>
        <Hairline />
        <ul>
          {units.map((u) => (
            <li key={u.id} className="grid grid-cols-[3rem_1fr] gap-x-6 gap-y-2 border-b border-base-line py-6 md:grid-cols-[3rem_1fr_8rem_1fr]">
              <span className="label tabular pt-2 text-muted">{String(u.number).padStart(2, "0")}</span>
              <span className="display text-3xl">{u.name}</span>
              <span className="label col-start-2 pt-2 text-muted md:col-start-auto">{u.status.toLowerCase()}</span>
              <span className="col-start-2 text-small text-muted md:col-start-auto">
                {u.placeholderFields.length ? (
                  <>
                    <span className="label mr-3 text-accent">Needs info</span>
                    {describePlaceholders(u.placeholderFields).slice(0, 4).join(", ")}
                    {u.placeholderFields.length > 4 ? ` +${u.placeholderFields.length - 4} more` : ""}
                  </>
                ) : (
                  "Complete"
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
