import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { monthCalendar } from "@/features/ops/calendar";
import { addDays, formatDate, weekday } from "@/lib/dates";
import { env } from "@/lib/env";
import { SectionLabel, cx } from "@/ui/primitives";
import { BlockForm, BlockPill, ChannelSync } from "./controls";

export const metadata = { title: "Calendar" };
export const instant = false;

const BAR: Record<string, string> = {
  HELD: "border border-dashed border-muted/60 text-muted",
  CONFIRMED: "bg-accent/85 text-base",
  CHECKED_IN: "bg-ok/85 text-base",
  COMPLETED: "bg-text/25 text-text",
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const admin = await requireAdmin();
  const { month } = await searchParams;
  const cal = await monthCalendar(month ?? "");
  const site = env("site").NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const cols = `minmax(9rem,12rem) repeat(${cal.days}, minmax(2rem,1fr))`;
  const label = new Date(`${cal.first}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-4">
          <SectionLabel index={1}>Calendar</SectionLabel>
          <h1 className="display text-display-md">{label}</h1>
        </div>
        <nav aria-label="Months" className="flex items-center gap-6">
          <Link href={`?month=${cal.prev}`} className="label hover:text-accent">
            ← Earlier
          </Link>
          <Link href="/admin/calendar" className="label text-muted hover:text-text">
            Today
          </Link>
          <Link href={`?month=${cal.next}`} className="label hover:text-accent">
            Later →
          </Link>
        </nav>
      </header>

      <div className="overflow-x-auto border border-base-line" role="region" aria-label={`Bookings and blocks, ${label}`} tabIndex={0}>
        <div className="grid min-w-[64rem]" style={{ gridTemplateColumns: cols }}>
          <div className="sticky left-0 z-10 border-b border-base-line bg-base" />
          {Array.from({ length: cal.days }, (_, i) => {
            const d = addDays(cal.first, i);
            const wk = weekday(d);
            return (
              <div key={d} className={cx("border-b border-l border-base-line py-2 text-center text-[0.6875rem] tabular", (wk === 5 || wk === 6) && "bg-base-raised", d === cal.today && "text-accent")}>
                <span className="block text-muted">{"SMTWTFS"[wk]}</span>
                {Number(d.slice(8))}
              </div>
            );
          })}
          {cal.units.map((u) => (
            <div key={u.id} className="contents">
              <div className="sticky left-0 z-10 flex flex-col justify-center border-b border-base-line bg-base px-3 py-3">
                <Link href={`/admin/bookings/new?unit=${u.id}`} className="text-small hover:text-accent" title="New booking here">
                  {u.name}
                </Link>
                {u.status !== "PUBLISHED" ? <span className="text-[0.6875rem] text-muted">{u.status.toLowerCase()}</span> : null}
              </div>
              <div className="relative grid min-h-12 border-b border-base-line" style={{ gridColumn: `2 / span ${cal.days}`, gridTemplateColumns: `repeat(${cal.days}, 1fr)` }}>
                {Array.from({ length: cal.days }, (_, i) => (
                  <span key={i} aria-hidden className={cx("border-l border-base-line", addDays(cal.first, i) === cal.today && "bg-accent/10")} style={{ gridColumn: i + 1, gridRow: 1 }} />
                ))}
                {u.bookings.map((b) =>
                  b.to > b.from ? (
                    <Link
                      key={b.code}
                      href={`/admin/bookings/${b.code}`}
                      title={`${b.guest} · ${formatDate(b.checkIn)} → ${formatDate(b.checkOut)} · ${b.status.toLowerCase()}`}
                      className={cx("z-[1] my-2 truncate px-2 py-1 text-[0.75rem] leading-tight hover:outline hover:outline-1 hover:outline-text", BAR[b.status])}
                      style={{ gridColumn: `${b.from + 1} / ${b.to + 1}`, gridRow: 1 }}
                    >
                      {b.guest}
                    </Link>
                  ) : null,
                )}
                {u.blocks.map((b) => (b.to > b.from ? <BlockPill key={b.id} block={b} /> : null))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="flex flex-wrap gap-6 text-small text-muted">
        <span><span className="mr-2 inline-block h-3 w-5 bg-accent/85 align-middle" />Confirmed</span>
        <span><span className="mr-2 inline-block h-3 w-5 bg-ok/85 align-middle" />Staying now</span>
        <span><span className="mr-2 inline-block h-3 w-5 bg-text/25 align-middle" />Stayed</span>
        <span><span className="mr-2 inline-block h-3 w-5 border border-dashed border-muted/60 align-middle" />Held, being paid</span>
        <span><span className="hatch mr-2 inline-block h-3 w-5 align-middle" />Blocked</span>
      </p>

      <section aria-labelledby="block" className="flex flex-col gap-6">
        <h2 id="block" className="display text-3xl">
          Block dates
        </h2>
        <BlockForm units={cal.units.map((u) => ({ id: u.id, name: u.name }))} />
      </section>

      <section aria-labelledby="sync" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 id="sync" className="display text-3xl">
            Other channels (iCal)
          </h2>
          <p className="max-w-[70ch] text-muted">
            If a residence is also listed on Airbnb or Booking.com, give that channel this residence&rsquo;s link, and paste that channel&rsquo;s calendar link here. Dates sync every 10 minutes from here and every 1–3 hours from their side, so a clash is still possible in that window: any clash is shown here, never overwritten.
          </p>
        </div>
        <ChannelSync units={cal.units.map((u) => ({ id: u.id, name: u.name, feed: u.feed }))} site={site} isOwner={admin.role === "OWNER"} />
      </section>
    </main>
  );
}
