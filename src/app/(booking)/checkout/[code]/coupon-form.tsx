"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyCoupon, removeCoupon } from "@/features/booking/actions";

/** Offer code: applied and priced on the server. */
export function CouponForm({ code, current }: { code: string; current: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.ok) {
        setValue("");
        router.refresh();
      } else setError(res.error ?? "That didn't work.");
    });

  if (current)
    return (
      <p className="flex items-baseline justify-between gap-4 text-small">
        <span className="text-muted">
          Offer <span className="label text-text">{current}</span> applied
        </span>
        <button type="button" disabled={busy} onClick={() => run(() => removeCoupon(code))} className="label text-muted hover:text-text">
          Remove
        </button>
      </p>
    );

  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) run(() => applyCoupon(code, value)); }}>
      <label htmlFor="coupon" className="label text-muted">
        Offer code
      </label>
      <div className="flex gap-3">
        <input id="coupon" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "coupon-err" : undefined}
          className="min-w-0 flex-1 border-b border-base-line bg-transparent py-2 tracking-[0.12em] text-text uppercase outline-none focus:border-accent" />
        <button type="submit" disabled={busy || !value.trim()} className="label text-accent hover:text-text disabled:opacity-40">
          {busy ? "Checking…" : "Apply"}
        </button>
      </div>
      {error ? <p id="coupon-err" role="alert" className="text-small text-danger">{error}</p> : null}
    </form>
  );
}
