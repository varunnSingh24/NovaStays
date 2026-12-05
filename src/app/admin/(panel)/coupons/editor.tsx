"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCoupon, setCouponActive, type CouponInput } from "@/features/ops/coupon-actions";
import { NumberInput, Select, TextInput } from "@/ui/admin-kit";
import { Button, cx } from "@/ui/primitives";

type C = Omit<CouponInput, "code"> & { code: string };
const rupees = (p: number | null | undefined) => (p == null ? null : p / 100);
const paise = (r: number | null) => (r == null ? null : Math.round(r * 100));

export function CouponEditor({ initial, units, usedLabel, readOnly = false }: { initial: C; units: { id: string; name: string }[]; usedLabel: string; readOnly?: boolean }) {
  const router = useRouter();
  const [c, setC] = useState(initial);
  const [open, setOpen] = useState(!initial.id);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast(ok);
        if (!initial.id) setC(initial);
      } else toast.error((r as { error: string }).error);
      router.refresh();
    });
  const describe = c.kind === "PERCENT" ? `${c.value / 100}% off the nights${c.maxDiscountPaise ? `, up to ₹${rupees(c.maxDiscountPaise)}` : ""}` : `₹${rupees(c.value)} off`;
  if (initial.id && !open)
    return (
      <div className={cx("flex flex-wrap items-center justify-between gap-4 border p-5", c.active ? "border-base-line" : "border-dashed border-muted/40")}>
        <div>
          <p className="display tabular text-2xl">{c.code}</p>
          <p className="text-small text-muted">
            {describe} · {usedLabel}
            {c.validTo ? ` · until ${c.validTo}` : ""}
            {c.active ? "" : " · off"}
          </p>
        </div>
        {!readOnly ? (
          <span className="flex gap-5">
            <Button variant="quiet" onClick={() => setOpen(true)}>Edit</Button>
            <Button variant="quiet" className="text-accent" disabled={pending} onClick={() => run(() => setCouponActive(initial.id!, !c.active), c.active ? "Code turned off" : "Code turned on")}>
              {c.active ? "Turn off" : "Turn on"}
            </Button>
          </span>
        ) : null}
      </div>
    );
  return (
    <fieldset disabled={readOnly} className="flex flex-col gap-6 border border-base-line p-6">
      <p className="label text-muted">{usedLabel}</p>
      <div className="grid gap-4 md:grid-cols-4">
        <TextInput label="Code" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} />
        <Select label="Kind" value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value as C["kind"], value: e.target.value === "PERCENT" ? 1000 : 100_000 })} options={[{ value: "PERCENT", label: "Percent off" }, { value: "FLAT", label: "Amount off" }]} />
        {c.kind === "PERCENT" ? (
          <NumberInput label="Percent" min={1} max={100} value={c.value / 100} onValue={(n) => setC({ ...c, value: Math.round((n ?? 0) * 100) })} />
        ) : (
          <NumberInput label="Amount ₹" min={1} value={rupees(c.value)} onValue={(n) => setC({ ...c, value: paise(n) ?? 0 })} />
        )}
        {c.kind === "PERCENT" ? <NumberInput label="Cap ₹ (optional)" min={0} value={rupees(c.maxDiscountPaise)} onValue={(n) => setC({ ...c, maxDiscountPaise: paise(n) })} /> : <span />}
        <TextInput label="Valid from" type="date" value={c.validFrom ?? ""} onChange={(e) => setC({ ...c, validFrom: e.target.value || null })} />
        <TextInput label="Valid until (inclusive)" type="date" value={c.validTo ?? ""} onChange={(e) => setC({ ...c, validTo: e.target.value || null })} />
        <NumberInput label="Total uses (optional)" min={1} value={c.maxRedemptions ?? null} onValue={(n) => setC({ ...c, maxRedemptions: n == null ? null : Math.round(n) })} />
        <NumberInput label="Per guest (optional)" min={1} value={c.perGuestLimit ?? null} onValue={(n) => setC({ ...c, perGuestLimit: n == null ? null : Math.round(n) })} />
        <NumberInput label="Minimum nights (optional)" min={1} value={c.minNights ?? null} onValue={(n) => setC({ ...c, minNights: n == null ? null : Math.round(n) })} />
        <NumberInput label="Minimum stay value ₹ (optional)" min={0} value={rupees(c.minSubtotalPaise)} onValue={(n) => setC({ ...c, minSubtotalPaise: paise(n) })} />
      </div>
      <div className="flex flex-col gap-2">
        <p className="label text-muted">Residences (none ticked: all)</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {units.map((u) => (
            <label key={u.id} className="flex items-center gap-2">
              <input type="checkbox" checked={c.unitIds.includes(u.id)} onChange={(e) => setC({ ...c, unitIds: e.target.checked ? [...c.unitIds, u.id] : c.unitIds.filter((x) => x !== u.id) })} />
              {u.name}
            </label>
          ))}
        </div>
      </div>
      {!readOnly ? (
        <div className="flex gap-6">
          <Button variant="accent" disabled={pending || !c.code} onClick={() => run(() => saveCoupon(c), initial.id ? "Code saved" : "Code created")}>
            {initial.id ? "Save" : "Create code"}
          </Button>
          {initial.id ? <Button variant="quiet" onClick={() => (setC(initial), setOpen(false))}>Cancel</Button> : null}
        </div>
      ) : null}
    </fieldset>
  );
}
