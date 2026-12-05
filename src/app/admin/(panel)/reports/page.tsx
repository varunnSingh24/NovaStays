import { requireAdmin } from "@/features/auth/guards";
import { report, reportRange } from "@/features/ops/reports";
import { addDays, formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { SectionLabel } from "@/ui/primitives";

export const metadata = { title: "Reports" };
export const instant = false;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const SOURCE: Record<string, string> = { DIRECT: "Website", PHONE: "Phone", WALK_IN: "Walk-in", OTHER_MANUAL: "Other", ICAL_IMPORT: "iCal" };
const field = "border-0 border-b border-text/25 bg-transparent pb-2 text-text outline-none focus:border-accent";

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-2 border-t border-base-line pt-4">
      <dt className="label text-muted">{label}</dt>
      <dd className="display text-4xl tabular">{value}</dd>
      {note ? <dd className="text-small text-muted">{note}</dd> : null}
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdmin({ role: "OWNER" });
  const sp = await searchParams;
  const { from, to } = reportRange(sp.from, sp.to);
  const r = await report(from, to);
  const q = `from=${from}&to=${to}`;
  return (
    <main className="flex flex-col gap-12 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <SectionLabel index={1}>Reports</SectionLabel>
        <h1 className="display text-display-md">
          {formatDate(from, "long")} – {formatDate(addDays(to, -1), "long")}
        </h1>
        <form className="flex flex-wrap items-end gap-6">
          <label className="flex flex-col gap-2">
            <span className="label text-muted">From</span>
            <input type="date" name="from" defaultValue={from} className={field} />
          </label>
          <label className="flex flex-col gap-2">
            <span className="label text-muted">To (not included)</span>
            <input type="date" name="to" defaultValue={to} className={field} />
          </label>
          <button className="label border border-base-line px-5 py-3 hover:border-text">Show</button>
          <a href={`/api/admin/reports?type=bookings&${q}`} className="label py-3 text-accent hover:text-text">Bookings CSV</a>
          <a href={`/api/admin/reports?type=gst&${q}`} className="label py-3 text-accent hover:text-text">GST register CSV</a>
        </form>
      </header>

      <section aria-labelledby="stays" className="flex flex-col gap-6">
        <h2 id="stays" className="label text-muted">Stays</h2>
        <dl className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <Stat label="Occupancy" value={pct(r.occupancy)} note={`${r.nightsSold} of ${r.availableNights} nights (published residences)`} />
          <Stat label="Nights sold" value={String(r.nightsSold)} />
          <Stat label="Average nightly rate" value={formatINR(r.adrPaise)} note="Room revenue ÷ nights, before GST, after offers" />
          <Stat label="Room revenue" value={formatINR(r.roomRevenuePaise)} note="Nights in this period only" />
        </dl>
      </section>

      <section aria-labelledby="money" className="flex flex-col gap-6">
        <h2 id="money" className="label text-muted">Money in and out (by date received)</h2>
        <dl className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <Stat label="Received" value={formatINR(r.receivedPaise)} note={r.receivedOfflinePaise ? `${formatINR(r.receivedOfflinePaise)} of it offline` : undefined} />
          <Stat label="Refunded" value={formatINR(r.refundedPaise)} note={r.depositsReturnedPaise ? `${formatINR(r.depositsReturnedPaise)} of it deposits` : undefined} />
          <Stat label="Net" value={formatINR(r.netPaise)} />
        </dl>
      </section>

      <section aria-labelledby="gst" className="flex flex-col gap-6">
        <h2 id="gst" className="label text-muted">GST (invoices less credit notes issued)</h2>
        <dl className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <Stat label="Taxable value" value={formatINR(r.gst.taxablePaise)} note={`${r.gst.invoices} invoices, ${r.gst.creditNotes} credit notes`} />
          <Stat label="CGST" value={formatINR(r.gst.cgstPaise)} />
          <Stat label="SGST" value={formatINR(r.gst.sgstPaise)} />
        </dl>
        <p className="text-small text-muted">For filing, give your CA the GST register CSV. These figures are a summary, not a return.</p>
      </section>

      <section aria-labelledby="units" className="flex flex-col gap-4">
        <h2 id="units" className="label text-muted">By residence</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-small">
            <thead className="label text-muted">
              <tr className="border-b border-base-line">
                <th className="py-3 font-normal">Residence</th>
                <th className="py-3 text-right font-normal">Nights</th>
                <th className="py-3 text-right font-normal">Occupancy</th>
                <th className="py-3 text-right font-normal">Room revenue</th>
              </tr>
            </thead>
            <tbody>
              {r.units.map((u) => (
                <tr key={u.id} className="border-b border-base-line">
                  <td className="py-3">{u.name}</td>
                  <td className="tabular py-3 text-right">{u.nights}</td>
                  <td className="tabular py-3 text-right">{pct(u.occupancy)}</td>
                  <td className="tabular py-3 text-right">{formatINR(u.roomRevenuePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {r.sources.length ? (
          <p className="text-small text-muted">
            By source: {r.sources.map((s) => `${SOURCE[s.source] ?? s.source} ${s.stays} stay${s.stays === 1 ? "" : "s"}, ${s.nights} nights`).join(" · ")}
          </p>
        ) : null}
      </section>
    </main>
  );
}
