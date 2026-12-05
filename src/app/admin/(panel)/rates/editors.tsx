"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addSeasonToUnits, deletePolicy, savePolicy, saveTaxRules } from "@/features/ops/rates-actions";
import type { ActionResult } from "@/lib/action-result";
import { NumberInput, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast(ok);
      else toast.error(r.error);
      router.refresh();
    });
  return { pending, run };
}
const rupees = (p: number | null) => (p == null ? null : p / 100);
const paise = (r: number | null | undefined) => (r == null ? null : Math.round(r * 100));

type Tax = { name: string; minTariffPaise: number; maxTariffPaise: number | null; rateBps: number; sacCode: string; effectiveFrom: string; effectiveTo: string | null };

export function TaxEditor({ initial, readOnly }: { initial: Tax[]; readOnly: boolean }) {
  const [rows, setRows] = useState(initial);
  const { pending, run } = useSave();
  const upd = (i: number, patch: Partial<Tax>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <fieldset disabled={readOnly} className="flex flex-col gap-4">
      {rows.map((t, i) => (
        <div key={i} className="grid grid-cols-2 gap-4 border-b border-base-line pb-4 md:grid-cols-[1.4fr_1fr_1fr_0.7fr_0.8fr_1fr_1fr_auto] md:items-end">
          <TextInput label="Name" id={`t-n-${i}`} value={t.name} onChange={(e) => upd(i, { name: e.target.value })} />
          <NumberInput label="From ₹/night" id={`t-a-${i}`} min={0} value={rupees(t.minTariffPaise)} onValue={(n) => upd(i, { minTariffPaise: paise(n) ?? 0 })} />
          <NumberInput label="Up to ₹/night" id={`t-b-${i}`} min={0} value={rupees(t.maxTariffPaise)} hint="Empty: no limit" onValue={(n) => upd(i, { maxTariffPaise: paise(n) })} />
          <NumberInput label="GST %" id={`t-r-${i}`} min={0} max={28} step={0.5} value={t.rateBps / 100} onValue={(n) => upd(i, { rateBps: Math.round((n ?? 0) * 100) })} />
          <TextInput label="SAC" id={`t-s-${i}`} value={t.sacCode} onChange={(e) => upd(i, { sacCode: e.target.value })} />
          <TextInput label="From date" id={`t-f-${i}`} type="date" value={t.effectiveFrom} onChange={(e) => upd(i, { effectiveFrom: e.target.value })} />
          <TextInput label="Until (excl.)" id={`t-u-${i}`} type="date" value={t.effectiveTo ?? ""} onChange={(e) => upd(i, { effectiveTo: e.target.value || null })} />
          <Button type="button" variant="quiet" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
            Remove
          </Button>
        </div>
      ))}
      {!readOnly ? (
        <div className="flex gap-6">
          <Button type="button" variant="quiet" onClick={() => setRows((r) => [...r, { name: "GST", minTariffPaise: 0, maxTariffPaise: null, rateBps: 1800, sacCode: "996311", effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: null }])}>
            + Add a slab
          </Button>
          <Button type="button" variant="accent" disabled={pending} onClick={() => run(() => saveTaxRules(rows), "GST slabs saved")}>
            Save GST slabs
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

type Policy = { id?: string; name: string; summary: string; refundsFees: boolean; rules: { minHoursBeforeCheckIn: number; refundPercent: number }[] };

export function PolicyEditor({ initial, readOnly, usage }: { initial: Policy; readOnly: boolean; usage: string }) {
  const [p, setP] = useState(initial);
  const { pending, run } = useSave();
  const rule = (i: number, patch: Partial<Policy["rules"][number]>) => setP((s) => ({ ...s, rules: s.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  return (
    <fieldset disabled={readOnly} className="flex flex-col gap-4 border border-base-line p-6">
      <p className="label text-muted">{usage}</p>
      <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
        <TextInput label="Name" id={`p-n-${p.id ?? "new"}`} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        <TextInput label="Summary guests read" id={`p-s-${p.id ?? "new"}`} value={p.summary} onChange={(e) => setP({ ...p, summary: e.target.value })} />
      </div>
      <div className="flex flex-col gap-3">
        {p.rules.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-4">
            <NumberInput label="At least (hours before check-in)" id={`p-h-${p.id ?? "new"}-${i}`} min={0} value={r.minHoursBeforeCheckIn} hint={r.minHoursBeforeCheckIn >= 24 ? `${Math.round((r.minHoursBeforeCheckIn / 24) * 10) / 10} days` : undefined} onValue={(n) => rule(i, { minHoursBeforeCheckIn: Math.max(0, Math.round(n ?? 0)) })} />
            <NumberInput label="Refund % of the stay" id={`p-r-${p.id ?? "new"}-${i}`} min={0} max={100} value={r.refundPercent} onValue={(n) => rule(i, { refundPercent: Math.max(0, Math.min(100, Math.round(n ?? 0))) })} />
            <Button type="button" variant="quiet" onClick={() => setP({ ...p, rules: p.rules.filter((_, j) => j !== i) })}>
              Remove
            </Button>
          </div>
        ))}
        {!readOnly ? (
          <Button type="button" variant="quiet" className="self-start" onClick={() => setP({ ...p, rules: [...p.rules, { minHoursBeforeCheckIn: 48, refundPercent: 50 }] })}>
            + Add a rule
          </Button>
        ) : null}
      </div>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={p.refundsFees} onChange={(e) => setP({ ...p, refundsFees: e.target.checked })} />
        <span>Refund the cleaning fee in full on any cancellation</span>
      </label>
      {!readOnly ? (
        <div className="flex gap-6">
          <Button type="button" variant="accent" disabled={pending} onClick={() => run(() => savePolicy(p), p.id ? "Policy saved" : "Policy added")}>
            {p.id ? "Save policy" : "Add policy"}
          </Button>
          {p.id ? (
            <Button type="button" variant="quiet" className="text-danger" disabled={pending} onClick={() => window.confirm(`Delete “${p.name}”?`) && run(() => deletePolicy(p.id!), "Policy deleted")}>
              Delete
            </Button>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}

export function BulkSeason({ units }: { units: { id: string; name: string }[] }) {
  const [v, setV] = useState({ unitIds: [] as string[], name: "", startDate: "", endDate: "", nightly: null as number | null, weekend: null as number | null, minNights: null as number | null, priority: 10 });
  const { pending, run } = useSave();
  return (
    <details className="border border-base-line p-6">
      <summary className="label cursor-pointer text-accent">Add a season to several residences</summary>
      <div className="mt-6 flex flex-col gap-6">
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {units.map((u) => (
            <label key={u.id} className="flex items-center gap-2">
              <input type="checkbox" checked={v.unitIds.includes(u.id)} onChange={(e) => setV({ ...v, unitIds: e.target.checked ? [...v.unitIds, u.id] : v.unitIds.filter((x) => x !== u.id) })} />
              {u.name}
            </label>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          <TextInput label="Name" value={v.name} placeholder="Diwali" onChange={(e) => setV({ ...v, name: e.target.value })} />
          <TextInput label="First night" type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} />
          <TextInput label="Ends (check-out)" type="date" value={v.endDate} onChange={(e) => setV({ ...v, endDate: e.target.value })} />
          <NumberInput label="Priority" value={v.priority} hint="Higher wins where seasons overlap" onValue={(n) => setV({ ...v, priority: Math.round(n ?? 0) })} />
          <NumberInput label="Nightly ₹" value={v.nightly} onValue={(n) => setV({ ...v, nightly: n })} />
          <NumberInput label="Weekend ₹" value={v.weekend} onValue={(n) => setV({ ...v, weekend: n })} />
          <NumberInput label="Min nights" value={v.minNights} onValue={(n) => setV({ ...v, minNights: n == null ? null : Math.round(n) })} />
        </div>
        <Button
          type="button"
          variant="accent"
          className="self-start"
          disabled={pending}
          onClick={() =>
            run(
              () => addSeasonToUnits({ unitIds: v.unitIds, name: v.name, startDate: v.startDate, endDate: v.endDate, nightlyPaise: paise(v.nightly), weekendNightlyPaise: paise(v.weekend), minNights: v.minNights, priority: v.priority }),
              `Season added to ${v.unitIds.length} residence${v.unitIds.length === 1 ? "" : "s"}`,
            )
          }
        >
          Add season
        </Button>
      </div>
    </details>
  );
}
