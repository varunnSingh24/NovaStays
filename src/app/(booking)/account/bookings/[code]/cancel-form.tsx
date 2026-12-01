"use client";

import { useActionState, useState } from "react";
import { cancelMyBooking, type CancelState } from "@/features/account/actions";

/** Two steps: open, read what you'll get back, tick, cancel. */
export function CancelForm({ code, refundLabel, summary }: { code: string; refundLabel: string; summary: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<CancelState, FormData>(cancelMyBooking, null);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="label self-start border border-ink-line px-7 py-4 hover:border-danger hover:text-danger">
        Cancel this booking
      </button>
    );
  return (
    <form action={action} className="flex flex-col gap-4 border border-danger/60 p-6">
      <input type="hidden" name="code" value={code} />
      <p className="display text-2xl">
        Cancel and get back <span className="tabular">{refundLabel}</span>?
      </p>
      <p className="text-stone">{summary} The dates are released straight away, and this can&rsquo;t be undone.</p>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="confirm" value="yes" required className="mt-1 accent-[var(--color-danger)]" />
        <span>Yes, cancel booking {code}.</span>
      </label>
      <div className="flex flex-wrap gap-4">
        <button type="submit" disabled={pending} className="label bg-danger px-7 py-4 text-ink disabled:opacity-60">
          {pending ? "Cancelling…" : "Cancel booking"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="label px-4 py-4 text-stone hover:text-bone">
          Keep it
        </button>
      </div>
      {state && !state.ok ? (
        <p role="alert" className="text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
