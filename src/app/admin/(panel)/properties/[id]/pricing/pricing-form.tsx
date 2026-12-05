"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { PricingInput } from "@/features/units/pricing";
import { savePricing } from "@/features/units/settings-actions";
import { NumberInput, TextInput } from "@/ui/admin-kit";
import { Button, Hairline, cx } from "@/ui/primitives";

const NIGHTS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function PricingForm({ unitId, initial, readOnly }: { unitId: string; initial: PricingInput; readOnly: boolean }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);
  const set = <K extends keyof PricingInput>(k: K, v: PricingInput[K]) => setP((x) => ({ ...x, [k]: v }));
  const rupee = (n: number | null) => (n == null ? null : Math.max(0, Math.round(n)));
  const season = (i: number, patch: Partial<PricingInput["seasons"][number]>) =>
    set("seasons", p.seasons.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <form
      className="flex max-w-4xl flex-col gap-12"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await savePricing(unitId, p);
          if (!res.ok) {
            setErrors(res.fieldErrors ?? {});
            return void toast.error(res.error);
          }
          setErrors({});
          toast("Prices saved. New quotes use them straight away.");
          router.refresh();
        });
      }}
    >
      {readOnly ? (
        <p className="border-l border-accent pl-4 text-muted">Only the owner can change prices. You can see them here.</p>
      ) : (
        <p className="text-small text-muted">
          Prices apply to new quotes as soon as you save. Bookings already made keep the price they were made at. All amounts in ₹, before GST.
        </p>
      )}

      <fieldset disabled={readOnly} className="flex flex-col gap-12">
        <section className="grid grid-cols-2 gap-8 md:grid-cols-3">
          <NumberInput label="Nightly rate (₹)" min={0} value={p.baseNightly} error={errors.baseNightly} onValue={(n) => set("baseNightly", rupee(n) ?? 0)} />
          <NumberInput label="Weekend nightly (₹)" min={0} value={p.weekendNightly} hint="Leave empty to use the nightly rate." onValue={(n) => set("weekendNightly", rupee(n))} />
          <fieldset className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <legend className="label mb-2 text-muted">Weekend nights</legend>
            <div className="flex flex-wrap gap-2">
              {NIGHTS.map((n, i) => {
                const on = p.weekendNights.includes(i);
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("weekendNights", on ? p.weekendNights.filter((x) => x !== i) : [...p.weekendNights, i].sort())}
                    className={cx("label border px-2.5 py-1.5", on ? "border-accent text-text" : "border-base-line text-muted")}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <p className="text-small text-muted/80">The night of the day, e.g. Fri = Friday night.</p>
          </fieldset>
          <NumberInput label="Minimum nights" min={1} value={p.minNights} error={errors.minNights} onValue={(n) => set("minNights", Math.max(1, Math.round(n ?? 1)))} />
          <NumberInput label="Maximum nights" min={1} value={p.maxNights} error={errors.maxNights} hint="Empty for no limit." onValue={(n) => set("maxNights", n == null ? null : Math.round(n))} />
        </section>

        <Hairline />

        <section className="grid grid-cols-2 gap-8 md:grid-cols-3">
          <NumberInput label="Cleaning fee (₹)" min={0} value={p.cleaningFee} hint="Once per stay." onValue={(n) => set("cleaningFee", rupee(n) ?? 0)} />
          <NumberInput label="Extra guest (₹ / night)" min={0} value={p.extraGuest} hint="Per guest above the base number." onValue={(n) => set("extraGuest", rupee(n) ?? 0)} />
          <NumberInput label="Security deposit (₹)" min={0} value={p.deposit} hint="0 for none." onValue={(n) => set("deposit", rupee(n) ?? 0)} />
        </section>

        <Hairline />

        <section className="flex flex-col gap-6" aria-labelledby="seasons">
          <div>
            <h2 id="seasons" className="display text-3xl">Seasons</h2>
            <p className="text-small text-muted">Override prices for date ranges. Where seasons overlap, the higher priority wins.</p>
          </div>
          {p.seasons.map((s, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-4 border-b border-base-line pb-6 md:grid-cols-[1.2fr_9rem_9rem_7rem_7rem_5rem_5rem_auto]">
              <TextInput label="Name" id={`s-n-${i}`} value={s.name} placeholder="Diwali" error={errors[`seasons.${i}.name`]} onChange={(e) => season(i, { name: e.target.value })} />
              <TextInput label="First night" id={`s-a-${i}`} type="date" value={s.startDate} onChange={(e) => season(i, { startDate: e.target.value })} />
              <TextInput label="Ends (check-out)" id={`s-b-${i}`} type="date" value={s.endDate} error={errors[`seasons.${i}.endDate`]} onChange={(e) => season(i, { endDate: e.target.value })} />
              <NumberInput label="Nightly ₹" id={`s-r-${i}`} value={s.nightly} error={errors[`seasons.${i}.nightly`]} onValue={(n) => season(i, { nightly: rupee(n) })} />
              <NumberInput label="Weekend ₹" id={`s-w-${i}`} value={s.weekendNightly} onValue={(n) => season(i, { weekendNightly: rupee(n) })} />
              <NumberInput label="Min nights" id={`s-m-${i}`} value={s.minNights} onValue={(n) => season(i, { minNights: n == null ? null : Math.max(1, Math.round(n)) })} />
              <NumberInput label="Priority" id={`s-p-${i}`} value={s.priority} onValue={(n) => season(i, { priority: Math.max(0, Math.round(n ?? 0)) })} />
              <Button type="button" variant="quiet" onClick={() => set("seasons", p.seasons.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="quiet"
            className="self-start"
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              const week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
              set("seasons", [...p.seasons, { name: "", startDate: today, endDate: week, nightly: null, weekendNightly: null, minNights: null, priority: 0 }]);
            }}
          >
            + Add a season
          </Button>
        </section>
      </fieldset>

      {!readOnly ? (
        <div className="sticky bottom-0 -mx-[var(--spacing-margin)] flex items-center gap-6 border-t border-base-line bg-base/95 px-[var(--spacing-margin)] py-4 backdrop-blur-sm md:mx-0 md:px-0">
          <Button type="submit" variant="accent" disabled={!dirty || pending}>
            {pending ? "Saving…" : "Save prices"}
          </Button>
          {dirty ? (
            <Button type="button" variant="quiet" onClick={() => setP(initial)}>
              Undo changes
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
