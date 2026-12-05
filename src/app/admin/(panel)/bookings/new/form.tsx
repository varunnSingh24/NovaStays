"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createManual, previewManual } from "@/features/ops/booking-actions";
import type { LineItem } from "@/features/pricing/quote";
import { formatINR } from "@/lib/money";
import { NumberInput, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

type Unit = { id: string; name: string; maxGuests: number };

export function ManualBookingForm({ units, countries, initial }: { units: Unit[]; countries: { code: string; name: string }[]; initial: { unitId: string; from: string; to: string } }) {
  const router = useRouter();
  const [v, setV] = useState({
    unitId: initial.unitId, from: initial.from, to: initial.to, adults: 2, children: 0,
    source: "PHONE" as "PHONE" | "WALK_IN" | "OTHER_MANUAL",
    fullName: "", email: "", phone: "", nationality: "IN",
    agreed: null as number | null, ignoreMinNights: false,
    paid: "UNPAID" as "PAID" | "UNPAID", method: "UPI", reference: "", notes: "", notifyGuest: true,
  });
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));
  const [price, setPrice] = useState<{ totalPaise: number; lines: LineItem[]; nights: number } | { error: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const input = () => ({
    unitId: v.unitId, from: v.from, to: v.to, adults: v.adults, children: v.children, source: v.source,
    fullName: v.fullName || "Pending", email: v.email, phone: v.phone, nationality: v.nationality,
    agreedNightlyPaise: v.agreed == null ? null : Math.round(v.agreed * 100), ignoreMinNights: v.ignoreMinNights,
    paid: v.paid, method: v.method, reference: v.reference, notes: v.notes, notifyGuest: v.notifyGuest,
  });

  // Live price as the dates, guests and agreed rate change.
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (!v.unitId || !v.from || !v.to || v.to <= v.from) return setPrice(null);
      const r = await previewManual(input());
      if (live) setPrice(r.ok ? { totalPaise: r.totalPaise, lines: r.lines, nights: r.nights } : { error: r.error });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.unitId, v.from, v.to, v.adults, v.children, v.agreed, v.ignoreMinNights]);

  const submit = () =>
    start(async () => {
      setErrors({});
      const r = await createManual({ ...input(), fullName: v.fullName });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast(`Booked: ${r.code}`);
      router.push(`/admin/bookings/${r.code}`);
    });

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
      <form className="flex flex-col gap-10" onSubmit={(e) => (e.preventDefault(), submit())}>
        <fieldset className="grid gap-6 md:grid-cols-2">
          <legend className="label mb-6 text-muted">The stay</legend>
          <Select label="Residence" value={v.unitId} onChange={(e) => set("unitId", e.target.value)} options={units.map((u) => ({ value: u.id, label: u.name }))} />
          <Select label="Booked by" value={v.source} onChange={(e) => set("source", e.target.value as typeof v.source)} options={[{ value: "PHONE", label: "Phone" }, { value: "WALK_IN", label: "Walk-in" }, { value: "OTHER_MANUAL", label: "Other" }]} />
          <TextInput label="Check-in" type="date" value={v.from} error={errors.from} onChange={(e) => set("from", e.target.value)} />
          <TextInput label="Check-out" type="date" value={v.to} error={errors.to} onChange={(e) => set("to", e.target.value)} />
          <NumberInput label="Adults" min={1} value={v.adults} onValue={(n) => set("adults", Math.max(1, Math.round(n ?? 1)))} />
          <NumberInput label="Children" min={0} value={v.children} onValue={(n) => set("children", Math.max(0, Math.round(n ?? 0)))} />
          <NumberInput label="Agreed nightly rate (₹, before GST)" min={0} value={v.agreed} hint="Leave empty to use the residence's rates." onValue={(n) => set("agreed", n)} />
          <label className="flex items-center gap-3 self-end pb-2">
            <input type="checkbox" checked={v.ignoreMinNights} onChange={(e) => set("ignoreMinNights", e.target.checked)} />
            <span>Allow shorter than the minimum stay</span>
          </label>
        </fieldset>

        <fieldset className="grid gap-6 md:grid-cols-2">
          <legend className="label mb-6 text-muted">The guest</legend>
          <TextInput label="Full name" value={v.fullName} error={errors.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="off" />
          <Select label="Nationality" value={v.nationality} onChange={(e) => set("nationality", e.target.value)} options={countries.map((c) => ({ value: c.code, label: c.name }))} hint={v.nationality !== "IN" ? "Form C will be flagged as due." : undefined} />
          <TextInput label="Email" type="email" value={v.email} error={errors.email} onChange={(e) => set("email", e.target.value)} />
          <TextInput label="Mobile (WhatsApp)" value={v.phone} error={errors.phone} placeholder="+919876543210" onChange={(e) => set("phone", e.target.value)} />
        </fieldset>

        <fieldset className="grid gap-6 md:grid-cols-3">
          <legend className="label mb-6 text-muted">Payment</legend>
          <Select label="Paid?" value={v.paid} onChange={(e) => set("paid", e.target.value as typeof v.paid)} options={[{ value: "UNPAID", label: "Not yet" }, { value: "PAID", label: "Paid in full" }]} />
          {v.paid === "PAID" ? (
            <>
              <Select label="How" value={v.method} onChange={(e) => set("method", e.target.value)} options={["UPI", "Bank transfer", "Cash", "Card machine"].map((m) => ({ value: m, label: m }))} />
              <TextInput label="Reference (UTR, receipt no.)" value={v.reference} onChange={(e) => set("reference", e.target.value)} />
            </>
          ) : (
            <p className="self-end pb-2 text-small text-muted md:col-span-2">Record the payment on the booking when it arrives; the GST invoice is issued then.</p>
          )}
        </fieldset>

        <TextArea label="Notes for the team" rows={3} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={v.notifyGuest} onChange={(e) => set("notifyGuest", e.target.checked)} />
          <span>Send the guest the confirmation, reminder and thank-you (email, and WhatsApp to this number)</span>
        </label>
        <Button variant="accent" type="submit" className="self-start" disabled={pending || !price || "error" in price}>
          {pending ? "Booking…" : price && "totalPaise" in price ? `Confirm booking · ${formatINR(price.totalPaise)}` : "Confirm booking"}
        </Button>
      </form>

      <aside aria-label="Price" className="flex flex-col gap-3 self-start border border-base-line bg-base-raised/60 p-6 lg:sticky lg:top-8">
        <p className="label text-muted">Price</p>
        {!price ? (
          <p className="text-muted">Choose a residence and dates.</p>
        ) : "error" in price ? (
          <p className="text-danger" role="alert">{price.error}</p>
        ) : (
          <dl className="flex flex-col gap-2 text-small">
            {price.lines.map((l, i) => (
              <div key={i} className="flex justify-between gap-4">
                <dt className={l.kind === "CGST" || l.kind === "SGST" ? "text-muted" : ""}>{l.label}</dt>
                <dd className="tabular">{formatINR(l.totalPaise)}</dd>
              </div>
            ))}
            <div className="mt-2 flex items-baseline justify-between border-t border-base-line pt-3">
              <dt className="label">Total</dt>
              <dd className="display text-3xl tabular">{formatINR(price.totalPaise)}</dd>
            </div>
          </dl>
        )}
      </aside>
    </div>
  );
}
