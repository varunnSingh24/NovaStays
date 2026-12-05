"use client";

import type { UnitFields } from "@/features/units/editable";
import { NumberInput, SaveState, TextArea, TextInput } from "@/ui/admin-kit";
import { Button, Hairline, cx } from "@/ui/primitives";
import { useDraftForm } from "../use-draft-form";

type Keys = "houseRules" | "checkInTime" | "checkOutTime" | "cancellationPolicyId" | "customCancellation";

export function RulesForm({
  unitId,
  initial,
  presets,
  defaults,
}: {
  unitId: string;
  initial: Pick<UnitFields, Keys>;
  presets: { id: string; name: string; summary: string }[];
  defaults: { checkIn: string; checkOut: string };
}) {
  const { values: v, set, errors, state } = useDraftForm(unitId, initial);
  const custom = v.customCancellation;
  const mode = custom ? "custom" : (v.cancellationPolicyId ?? "default");

  const setRule = (i: number, patch: Partial<NonNullable<UnitFields["customCancellation"]>["rules"][number]>) =>
    custom && set("customCancellation", { ...custom, rules: custom.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <form className="flex max-w-4xl flex-col gap-14" onSubmit={(e) => e.preventDefault()}>
      <div className="flex justify-end">
        <SaveState state={state} />
      </div>

      <section className="grid grid-cols-2 gap-8 md:w-2/3" aria-label="Check-in and check-out">
        <TextInput label="Check-in from" type="time" value={v.checkInTime ?? ""} error={errors.checkInTime}
          hint={v.checkInTime ? undefined : `Using the default, ${defaults.checkIn}`} onChange={(e) => set("checkInTime", e.target.value || null)} />
        <TextInput label="Check-out by" type="time" value={v.checkOutTime ?? ""} error={errors.checkOutTime}
          hint={v.checkOutTime ? undefined : `Using the default, ${defaults.checkOut}`} onChange={(e) => set("checkOutTime", e.target.value || null)} />
      </section>

      <Hairline />

      <fieldset className="flex flex-col gap-4">
        <legend className="label mb-4 text-muted">Cancellation policy</legend>
        {[{ id: "default", name: "Business default", summary: "Whatever is set as the default in Settings." }, ...presets].map((p) => (
          <label key={p.id} className={cx("flex cursor-pointer gap-4 border p-4", mode === p.id ? "border-accent" : "border-base-line")}>
            <input
              type="radio"
              name="policy"
              checked={mode === p.id}
              onChange={() => {
                set("customCancellation", null);
                set("cancellationPolicyId", p.id === "default" ? null : p.id);
              }}
              className="mt-1 accent-[var(--uns-accent)]"
            />
            <span className="flex flex-col gap-1">
              <span className="text-text">{p.name}</span>
              <span className="text-small text-muted">{p.summary}</span>
            </span>
          </label>
        ))}
        <label className={cx("flex cursor-pointer gap-4 border p-4", mode === "custom" ? "border-accent" : "border-base-line")}>
          <input
            type="radio"
            name="policy"
            checked={mode === "custom"}
            onChange={() => {
              set("cancellationPolicyId", null);
              set("customCancellation", {
                summary: "Full refund up to 7 days before check-in, half up to 48 hours before, none after.",
                rules: [
                  { minHoursBeforeCheckIn: 168, refundPercent: 100 },
                  { minHoursBeforeCheckIn: 48, refundPercent: 50 },
                  { minHoursBeforeCheckIn: 0, refundPercent: 0 },
                ],
                refundsFees: true,
              });
            }}
            className="mt-1 accent-[var(--uns-accent)]"
          />
          <span className="flex flex-col gap-1">
            <span className="text-text">Custom for this property</span>
            <span className="text-small text-muted">Set your own refund steps.</span>
          </span>
        </label>

        {custom ? (
          <div className="flex flex-col gap-6 border-l border-accent pl-6">
            <TextArea label="What guests read" rows={2} value={custom.summary} error={errors["customCancellation.summary"]}
              onChange={(e) => set("customCancellation", { ...custom, summary: e.target.value })} />
            <p className="label text-muted">Refund steps · the first that applies wins</p>
            {custom.rules.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-4">
                <NumberInput label="At least … hours before check-in" id={`rule-h-${i}`} min={0} value={r.minHoursBeforeCheckIn}
                  onValue={(n) => setRule(i, { minHoursBeforeCheckIn: Math.max(0, Math.round(n ?? 0)) })} />
                <NumberInput label="Refund %" id={`rule-p-${i}`} min={0} max={100} value={r.refundPercent}
                  onValue={(n) => setRule(i, { refundPercent: Math.min(100, Math.max(0, Math.round(n ?? 0))) })} />
                <Button type="button" variant="quiet" disabled={custom.rules.length < 2}
                  onClick={() => set("customCancellation", { ...custom, rules: custom.rules.filter((_, j) => j !== i) })}>
                  Remove
                </Button>
              </div>
            ))}
            {custom.rules.length < 6 ? (
              <Button type="button" variant="quiet" className="self-start"
                onClick={() => set("customCancellation", { ...custom, rules: [...custom.rules, { minHoursBeforeCheckIn: 24, refundPercent: 25 }] })}>
                + Add a step
              </Button>
            ) : null}
            <label className="flex items-center gap-3 text-muted">
              <input type="checkbox" checked={custom.refundsFees} className="accent-[var(--uns-accent)]"
                onChange={(e) => set("customCancellation", { ...custom, refundsFees: e.target.checked })} />
              Refund the cleaning fee whenever a refund applies
            </label>
          </div>
        ) : null}
      </fieldset>

      <Hairline />

      <fieldset className="flex flex-col gap-6">
        <legend className="label mb-4 text-muted">House rules</legend>
        {v.houseRules.map((r, i) => (
          <div key={i} className="grid grid-cols-1 gap-4 border-b border-base-line pb-6 md:grid-cols-[14rem_1fr_auto] md:items-end">
            <TextInput label="Rule" id={`hr-t-${i}`} value={r.title} placeholder="Quiet hours" error={errors[`houseRules.${i}.title`]}
              onChange={(e) => set("houseRules", v.houseRules.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            <TextArea label="Detail" id={`hr-b-${i}`} rows={2} value={r.body} placeholder="10 pm to 7 am, out of respect for neighbours."
              onChange={(e) => set("houseRules", v.houseRules.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
            <Button type="button" variant="quiet" onClick={() => set("houseRules", v.houseRules.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-6">
          <Button type="button" variant="quiet" onClick={() => set("houseRules", [...v.houseRules, { title: "", body: "" }])}>
            + Add a rule
          </Button>
          {v.houseRules.length === 0 ? (
            <Button
              type="button"
              variant="quiet"
              onClick={() =>
                set("houseRules", [
                  { title: "Smoking", body: "" },
                  { title: "Pets", body: "" },
                  { title: "Parties and events", body: "" },
                  { title: "Visitors", body: "" },
                  { title: "Quiet hours", body: "" },
                ])
              }
            >
              Start from the usual five
            </Button>
          ) : null}
        </div>
      </fieldset>
    </form>
  );
}
