import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { SectionLabel } from "@/ui/primitives";
import { BulkSeason, PolicyEditor, TaxEditor } from "./editors";

export const metadata = { title: "Rates" };
export const instant = false;

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function RatesPage() {
  const admin = await requireAdmin();
  const [units, taxes, policies, settings] = await Promise.all([
    db.unit.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
      select: { id: true, name: true, status: true, cancellationPolicy: { select: { name: true } }, ratePlan: { include: { seasons: { orderBy: { startDate: "asc" } } } } },
    }),
    db.taxRule.findMany({ orderBy: [{ effectiveFrom: "desc" }, { minTariffPaise: "asc" }] }),
    db.cancellationPolicy.findMany({ where: { isPreset: true }, orderBy: { name: "asc" }, include: { _count: { select: { units: true } } } }),
    db.settings.findUnique({ where: { id: 1 }, select: { defaultCancellationId: true, placeholderFields: true } }),
  ]);
  const owner = admin.role === "OWNER";
  return (
    <main className="flex flex-col gap-16 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={1}>Rates</SectionLabel>
        <h1 className="display text-display-md">Prices, tax and cancellation</h1>
        <p className="max-w-[65ch] text-muted">Changes apply to new quotes. Every booking keeps the price, GST and cancellation rules it was made with. {owner ? "" : "Only the owner can change these."}</p>
      </header>

      <section aria-labelledby="units" className="flex flex-col gap-4">
        <h2 id="units" className="display text-3xl">Residences</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-small">
            <thead className="label text-muted">
              <tr className="border-b border-base-line">
                <th className="py-3 font-normal">Residence</th>
                <th className="py-3 text-right font-normal">Nightly</th>
                <th className="py-3 text-right font-normal">Weekend</th>
                <th className="py-3 text-right font-normal">Min nights</th>
                <th className="py-3 text-right font-normal">Cleaning</th>
                <th className="py-3 text-right font-normal">Extra guest</th>
                <th className="py-3 text-right font-normal">Deposit</th>
                <th className="py-3 pl-6 font-normal">Seasons</th>
                <th className="py-3 font-normal">Cancellation</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u) => {
                const r = u.ratePlan;
                return (
                  <tr key={u.id} className="border-b border-base-line align-top">
                    <td className="py-3">
                      <Link href={`/admin/properties/${u.id}/pricing`} className="hover:text-accent">{u.name}</Link>
                    </td>
                    <td className="tabular py-3 text-right">{r?.baseNightlyPaise ? formatINR(r.baseNightlyPaise) : <span className="text-accent">Not set</span>}</td>
                    <td className="tabular py-3 text-right">{r?.weekendNightlyPaise ? formatINR(r.weekendNightlyPaise) : "—"}</td>
                    <td className="tabular py-3 text-right">{r?.minNights ?? "—"}</td>
                    <td className="tabular py-3 text-right">{r ? formatINR(r.cleaningFeePaise) : "—"}</td>
                    <td className="tabular py-3 text-right">{r ? formatINR(r.extraGuestPaise) : "—"}</td>
                    <td className="tabular py-3 text-right">{r ? formatINR(r.depositPaise) : "—"}</td>
                    <td className="py-3 pl-6 text-muted">{r?.seasons.length ? r.seasons.map((s) => s.name).join(", ") : "—"}</td>
                    <td className="py-3 text-muted">{u.cancellationPolicy?.name ?? "Business default"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {owner ? <BulkSeason units={units.filter((u) => u.ratePlan).map((u) => ({ id: u.id, name: u.name }))} /> : null}
      </section>

      <section aria-labelledby="gst" className="flex flex-col gap-4">
        <h2 id="gst" className="display text-3xl">GST slabs</h2>
        <p className="max-w-[65ch] text-small text-muted">
          Each night is taxed at the slab its tariff (after offers) falls in; fees take the highest slab of the stay.
          {settings?.placeholderFields.includes("taxRates") ? <span className="text-accent"> Needs info: confirm these with your CA and save.</span> : null}
        </p>
        <TaxEditor
          readOnly={!owner}
          initial={taxes.map((t) => ({ name: t.name, minTariffPaise: t.minTariffPaise, maxTariffPaise: t.maxTariffPaise, rateBps: t.rateBps, sacCode: t.sacCode, effectiveFrom: iso(t.effectiveFrom)!, effectiveTo: iso(t.effectiveTo) }))}
        />
      </section>

      <section aria-labelledby="policies" className="flex flex-col gap-4">
        <h2 id="policies" className="display text-3xl">Cancellation policies</h2>
        <p className="max-w-[65ch] text-small text-muted">Choose one per residence under Properties → Rules, and the business default under Settings.</p>
        <div className="flex flex-col gap-6">
          {policies.map((p) => (
            <PolicyEditor
              key={p.id}
              readOnly={!owner}
              usage={`${p._count.units} residence${p._count.units === 1 ? "" : "s"}${settings?.defaultCancellationId === p.id ? " · business default" : ""}`}
              initial={{ id: p.id, name: p.name, summary: p.summary, refundsFees: p.refundsFees, rules: (p.rules as { minHoursBeforeCheckIn: number; refundPercent: number }[]) ?? [] }}
            />
          ))}
          {owner ? <PolicyEditor readOnly={false} usage="New" initial={{ name: "", summary: "", refundsFees: true, rules: [{ minHoursBeforeCheckIn: 168, refundPercent: 100 }, { minHoursBeforeCheckIn: 0, refundPercent: 0 }] }} /> : null}
        </div>
      </section>
    </main>
  );
}
