import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { listBookings } from "@/features/ops/bookings";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { StatusBadge } from "@/ui/admin-kit";
import { SectionLabel } from "@/ui/primitives";

export const metadata = { title: "Bookings" };
export const instant = false;

const STATUSES = ["ALL", "HELD", "CONFIRMED", "CHECKED_IN", "COMPLETED", "CANCELLED", "REFUNDED", "EXPIRED"];
const SOURCE: Record<string, string> = { DIRECT: "Website", PHONE: "Phone", WALK_IN: "Walk-in", OTHER_MANUAL: "Other", ICAL_IMPORT: "iCal" };
const field = "w-full border-0 border-b border-bone/25 bg-transparent pb-2 text-bone outline-none focus:border-brass";

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const data = await listBookings({ ...sp, page: Number(sp.page ?? 1) });
  const qs = (patch: Record<string, string | number>) => `?${new URLSearchParams({ ...(sp as Record<string, string>), ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-4">
          <SectionLabel index={1}>Bookings</SectionLabel>
          <h1 className="display text-display-md">
            {data.total} booking{data.total === 1 ? "" : "s"}
          </h1>
        </div>
        <Link href="/admin/bookings/new" className="label bg-brass px-6 py-3 text-ink hover:bg-bone">
          + Phone or walk-in booking
        </Link>
      </header>

      <form className="grid grid-cols-2 gap-6 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]" role="search" aria-label="Filter bookings">
        <label className="col-span-2 flex flex-col gap-2 md:col-span-1">
          <span className="label text-stone">Search</span>
          <input name="q" defaultValue={sp.q} placeholder="Code, name, email or phone" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">Status</span>
          <select name="status" defaultValue={sp.status ?? "ALL"} className={field}>
            {STATUSES.map((s) => (
              <option key={s} value={s} className="bg-ink">
                {s === "ALL" ? "All (no lapsed holds)" : s.replace("_", " ").toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">Residence</span>
          <select name="unit" defaultValue={sp.unit ?? ""} className={field}>
            <option value="" className="bg-ink">
              All
            </option>
            {data.units.map((u) => (
              <option key={u.id} value={u.id} className="bg-ink">
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">Staying from</span>
          <input type="date" name="from" defaultValue={sp.from} className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">Until</span>
          <input type="date" name="to" defaultValue={sp.to} className={field} />
        </label>
        <div className="flex items-end gap-4">
          <button className="label border border-ink-line px-5 py-3 hover:border-bone">Filter</button>
          <Link href="/admin/bookings" className="label py-3 text-stone hover:text-bone">
            Clear
          </Link>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-left text-small">
          <thead className="label text-stone">
            <tr className="border-b border-ink-line">
              <th className="py-3 pr-4 font-normal">Booking</th>
              <th className="py-3 pr-4 font-normal">Guest</th>
              <th className="py-3 pr-4 font-normal">Residence</th>
              <th className="py-3 pr-4 font-normal">Dates</th>
              <th className="py-3 pr-4 font-normal">Status</th>
              <th className="py-3 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((b) => (
              <tr key={b.code} className="border-b border-ink-line align-top hover:bg-ink-soft/60">
                <td className="py-4 pr-4">
                  <Link href={`/admin/bookings/${b.code}`} className="tabular text-bone underline decoration-ink-line underline-offset-4 hover:decoration-brass">
                    {b.code}
                  </Link>
                  <span className="block text-stone">{SOURCE[b.source]}</span>
                </td>
                <td className="py-4 pr-4">
                  {b.guest}
                  <span className="block text-stone">{b.contact}</span>
                </td>
                <td className="py-4 pr-4">{b.unit}</td>
                <td className="tabular py-4 pr-4">
                  {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                  <span className="block text-stone">{b.guests} guest{b.guests === 1 ? "" : "s"}</span>
                </td>
                <td className="py-4 pr-4">
                  <span className="flex flex-wrap gap-2">
                    <StatusBadge status={b.status} />
                    {b.formC === "PENDING" ? <span className="label border border-brass/60 px-2 py-0.5 text-[0.625rem] text-brass">Form C</span> : null}
                    {!b.paid && b.status !== "HELD" && b.status !== "EXPIRED" ? <span className="label border border-danger/60 px-2 py-0.5 text-[0.625rem] text-danger">Unpaid</span> : null}
                  </span>
                </td>
                <td className="tabular py-4 text-right">{formatINR(b.totalPaise)}</td>
              </tr>
            ))}
            {!data.rows.length ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-stone">
                  No bookings match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-6">
          {data.page > 1 ? <Link href={qs({ page: data.page - 1 })} className="label hover:text-brass">← Newer</Link> : null}
          <span className="label tabular text-stone">
            Page {data.page} of {data.pages}
          </span>
          {data.page < data.pages ? <Link href={qs({ page: data.page + 1 })} className="label hover:text-brass">Older →</Link> : null}
        </nav>
      ) : null}
    </main>
  );
}
