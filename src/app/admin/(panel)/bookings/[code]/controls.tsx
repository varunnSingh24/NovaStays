"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  cancelAsAdmin,
  checkIn,
  checkOut,
  documentLink,
  issueRefund,
  markFormCSubmitted,
  markRefundedOffline,
  recordPayment,
  resendConfirmation,
  retryRefund,
  revealFormC,
  saveNotes,
} from "@/features/ops/booking-actions";
import type { ActionResult } from "@/lib/action-result";
import { formatINR } from "@/lib/money";
import { Dialog, NumberInput, Select, TextArea, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

/** Run a server action, toast the outcome, refresh the page's data. */
function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const act = <T extends object>(fn: () => Promise<ActionResult<T>>, ok: string | ((r: T) => string), after?: (r: ActionResult<T>) => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast(typeof ok === "string" ? ok : ok(r));
      else toast.error(r.error);
      after?.(r);
      router.refresh();
    });
  return { pending, act };
}

export function StatusActions({ code, status, canCheckIn }: { code: string; status: string; canCheckIn: boolean }) {
  const { pending, act } = useAct();
  if (status === "CONFIRMED")
    return (
      <Button variant="accent" disabled={pending || !canCheckIn} title={canCheckIn ? undefined : "From the day before check-in"} onClick={() => act(() => checkIn(code), "Checked in")}>
        Check in
      </Button>
    );
  if (status === "CHECKED_IN")
    return (
      <Button variant="accent" disabled={pending} onClick={() => act(() => checkOut(code), "Checked out")}>
        Check out
      </Button>
    );
  return null;
}

export function ResendButton({ code }: { code: string }) {
  const { pending, act } = useAct();
  return (
    <Button variant="line" disabled={pending} onClick={() => act(() => resendConfirmation(code), (r) => `Confirmation sent (${r.sent} message${r.sent === 1 ? "" : "s"})`)}>
      Resend confirmation
    </Button>
  );
}

export function CancelBooking({ code, policyPaise, refundablePaise, summary, isOwner }: { code: string; policyPaise: number; refundablePaise: number; summary: string; isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"policy" | "full" | "none" | "custom">("policy");
  const [custom, setCustom] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [notifyGuest, setNotify] = useState(true);
  const { pending, act } = useAct();
  const amount = mode === "policy" ? policyPaise : mode === "full" ? refundablePaise : mode === "none" ? 0 : Math.min(refundablePaise, Math.round((custom ?? 0) * 100));
  if (!isOwner) return <p className="text-small text-muted">Only the owner can cancel and refund.</p>;
  return (
    <>
      <Button variant="line" className="border-danger/60 text-danger hover:border-danger" onClick={() => setOpen(true)}>
        Cancel booking…
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Cancel this booking">
        <p className="text-muted">
          Under its policy now: <span className="text-text">{formatINR(policyPaise)}</span>. {summary}
        </p>
        <Select
          label="Refund"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
          options={[
            { value: "policy", label: `By the policy (${formatINR(policyPaise)})` },
            { value: "full", label: `Everything paid (${formatINR(refundablePaise)})` },
            { value: "custom", label: "Another amount" },
            { value: "none", label: "No refund" },
          ]}
        />
        {mode === "custom" ? <NumberInput label="Amount (₹)" id="cancel-amount" min={0} max={refundablePaise / 100} value={custom} onValue={setCustom} hint={`Up to ${formatINR(refundablePaise)}`} /> : null}
        <TextArea label="Reason (kept in the record)" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={notifyGuest} onChange={(e) => setNotify(e.target.checked)} />
          <span>Tell the guest by email and WhatsApp</span>
        </label>
        <div className="flex flex-wrap gap-4">
          <Button
            variant="accent"
            className="bg-danger hover:bg-text"
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              act(
                () => cancelAsAdmin(code, { mode, customPaise: mode === "custom" ? amount : undefined, reason, notifyGuest }),
                (r) => `Cancelled. Refund ${formatINR(r.refundPaise)}`,
                (r) => r.ok && setOpen(false),
              )
            }
          >
            Cancel, refund {formatINR(amount)}
          </Button>
          <Button variant="quiet" onClick={() => setOpen(false)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function RefundButton({ code, refundablePaise, depositPaise, depositReturned }: { code: string; refundablePaise: number; depositPaise: number; depositReturned: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<"ADMIN_MANUAL" | "DEPOSIT_RETURN">(depositPaise && !depositReturned ? "DEPOSIT_RETURN" : "ADMIN_MANUAL");
  const [rupees, setRupees] = useState<number | null>(depositPaise && !depositReturned ? depositPaise / 100 : null);
  const [note, setNote] = useState("");
  const [nonce] = useState(() => crypto.randomUUID());
  const { pending, act } = useAct();
  if (refundablePaise <= 0) return null;
  return (
    <>
      <Button variant="line" onClick={() => setOpen(true)}>
        {depositPaise && !depositReturned ? "Return deposit / refund…" : "Refund…"}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Refund">
        <Select
          label="What for"
          value={reason}
          onChange={(e) => setReason(e.target.value as typeof reason)}
          options={[
            ...(depositPaise && !depositReturned ? [{ value: "DEPOSIT_RETURN", label: `Return the deposit (${formatINR(depositPaise)})` }] : []),
            { value: "ADMIN_MANUAL", label: "Goodwill or correction (issues a credit note)" },
          ]}
        />
        <NumberInput label="Amount (₹)" id="refund-amount" min={1} max={refundablePaise / 100} value={rupees} onValue={setRupees} hint={`Up to ${formatINR(refundablePaise)} is left to refund.`} />
        <TextInput label="Note (optional)" id="refund-note" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex gap-4">
          <Button
            variant="accent"
            disabled={pending || !rupees}
            onClick={() => act(() => issueRefund(code, { amountPaise: Math.round((rupees ?? 0) * 100), reason, note, nonce }), "Refund started", (r) => r.ok && setOpen(false))}
          >
            Refund {formatINR(Math.round((rupees ?? 0) * 100))}
          </Button>
          <Button variant="quiet" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function RefundRowActions({ code, refundId, status, offline }: { code: string; refundId: string; status: string; offline: boolean }) {
  const { pending, act } = useAct();
  if (status === "FAILED")
    return (
      <Button variant="quiet" className="text-accent" disabled={pending} onClick={() => act(() => retryRefund(code, refundId), "Trying again")}>
        Retry
      </Button>
    );
  if (status === "PENDING" && offline)
    return (
      <Button
        variant="quiet"
        className="text-accent"
        disabled={pending}
        onClick={() => {
          const ref = window.prompt("How and when did you refund it? (UPI reference, cash…)");
          if (ref) act(() => markRefundedOffline(code, refundId, ref), "Marked refunded");
        }}
      >
        Mark refunded
      </Button>
    );
  return null;
}

export function RecordPayment({ code, totalLabel }: { code: string; totalLabel: string }) {
  const [method, setMethod] = useState("UPI");
  const [ref, setRef] = useState("");
  const { pending, act } = useAct();
  return (
    <div className="flex flex-col gap-4 border border-danger/50 p-5">
      <p>
        Not paid yet. When the guest pays you <span className="tabular">{totalLabel}</span>, record it here; the GST invoice is issued then.
      </p>
      <div className="grid gap-4 md:grid-cols-[10rem_1fr_auto] md:items-end">
        <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)} options={["UPI", "Bank transfer", "Cash", "Card machine"].map((m) => ({ value: m, label: m }))} />
        <TextInput label="Reference (UTR, receipt no.)" value={ref} onChange={(e) => setRef(e.target.value)} />
        <Button variant="accent" disabled={pending} onClick={() => act(() => recordPayment(code, method, ref), "Payment recorded, invoice issued")}>
          Record payment
        </Button>
      </div>
    </div>
  );
}

export function Notes({ code, initial }: { code: string; initial: string }) {
  const [v, setV] = useState(initial);
  const { pending, act } = useAct();
  return (
    <div className="flex flex-col gap-3">
      <TextArea label="Notes for the team (guests never see these)" rows={4} value={v} onChange={(e) => setV(e.target.value)} />
      <Button variant="line" className="self-start" disabled={pending || v === initial} onClick={() => act(() => saveNotes(code, v), "Notes saved")}>
        Save notes
      </Button>
    </div>
  );
}

export function FormCNumbers({ code }: { code: string }) {
  const [shown, setShown] = useState<{ passport: string; visa: string | null } | null>(null);
  const { pending, act } = useAct();
  if (shown)
    return (
      <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-2 [overflow-wrap:anywhere]">
        <dt className="text-muted">Passport number</dt>
        <dd className="tabular select-all">{shown.passport}</dd>
        <dt className="text-muted">Visa number</dt>
        <dd className="tabular select-all">{shown.visa ?? "—"}</dd>
      </dl>
    );
  return (
    <Button variant="quiet" className="self-start text-accent" disabled={pending} onClick={() => act(() => revealFormC(code), "Shown (this view is logged)", (r) => r.ok && setShown({ passport: r.passport, visa: r.visa }))}>
      Show passport and visa numbers
    </Button>
  );
}

export function FormCSubmitted({ code }: { code: string }) {
  const [ref, setRef] = useState("");
  const { pending, act } = useAct();
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
      <TextInput label="FRRO reference after submitting" value={ref} onChange={(e) => setRef(e.target.value)} />
      <Button variant="accent" disabled={pending || ref.trim().length < 3} onClick={() => act(() => markFormCSubmitted(code, ref), "Form C marked submitted")}>
        Mark submitted
      </Button>
    </div>
  );
}

export function ViewDocument({ code, documentId, label }: { code: string; documentId: string; label: string }) {
  const { pending, act } = useAct();
  return (
    <Button variant="quiet" className="text-accent" disabled={pending} onClick={() => act(() => documentLink(code, documentId), "Opened (this view is logged)", (r) => r.ok && window.open(r.url, "_blank", "noopener"))}>
      View {label}
    </Button>
  );
}
