"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { theme } from "@/styles/theme.generated";

type RazorpayResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayFailure = { error: { code?: string; description?: string; reason?: string } };
type RazorpayInstance = { open(): void; on(event: "payment.failed", fn: (r: RazorpayFailure) => void): void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let loading: Promise<void> | null = null;
/** Razorpay Checkout's script, once per page, only when the guest is about to pay. */
function loadCheckout(src: string) {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

type State = { kind: "idle" } | { kind: "opening" } | { kind: "open" } | { kind: "verifying" } | { kind: "error"; message: string };

/**
 * Pay with Razorpay Checkout (UPI, cards, netbanking, wallets). The order and
 * amount come from the server; Razorpay's success response is checked by the
 * server before the page moves on. If the guest closes the window, nothing
 * is lost: the hold stays until its timer runs out.
 */
export function PayButton({ code, amountLabel, scriptUrl, disabled }: { code: string; amountLabel: string; scriptUrl: string; disabled: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });
  const busy = state.kind === "opening" || state.kind === "open" || state.kind === "verifying";
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const warm = useCallback(() => {
    if (!disabled) loadCheckout(scriptUrl).catch(() => {});
  }, [disabled, scriptUrl]);

  async function pay() {
    setState({ kind: "opening" });
    try {
      const [, res] = await Promise.all([
        loadCheckout(scriptUrl),
        fetch("/api/payments/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }),
      ]);
      const order = await res.json();
      if (!order.ok) {
        setState({ kind: "error", message: order.message ?? "Something went wrong. Try again." });
        if (res.status === 409) router.refresh();
        return;
      }
      const rz = new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        prefill: order.prefill,
        timeout: order.timeoutSeconds,
        theme: { color: theme.colours.accent, backdrop_color: theme.colours.text },
        retry: { enabled: true },
        modal: { confirm_close: true, ondismiss: () => mounted.current && setState({ kind: "idle" }) },
        handler: async (r: RazorpayResponse) => {
          setState({ kind: "verifying" });
          const v = await fetch("/api/payments/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, ...r }) })
            .then((x) => x.json())
            .catch(() => ({ ok: true, next: `/checkout/${code}` })); // the webhook will confirm it; the page shows "confirming"
          if (!v.ok) return setState({ kind: "error", message: v.message ?? "We couldn't verify that payment. If money left your account, it's safe: contact us with your booking code." });
          router.refresh();
        },
      });
      rz.on("payment.failed", (f) => {
        const why = f.error?.description?.replace(/\.$/, "");
        setState({ kind: "error", message: `The payment didn't go through${why ? `: ${why}` : ""}. Nothing was charged. You can try again, or use another method.` });
      });
      setState({ kind: "open" });
      rz.open();
    } catch {
      setState({ kind: "error", message: "The payment window couldn't load. Check your connection and try again." });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={pay}
        onPointerEnter={warm}
        onFocus={warm}
        disabled={disabled || busy}
        aria-describedby="pay-note"
        className="label self-start bg-accent px-7 py-4 text-base-raised transition-colors hover:bg-accent-deep disabled:cursor-not-allowed disabled:bg-accent/40"
      >
        {state.kind === "verifying" ? "Confirming…" : state.kind === "opening" ? "Opening…" : `Pay ${amountLabel}`}
      </button>
      <p id="pay-note" className="text-small text-muted" role={state.kind === "error" ? "alert" : "status"}>
        {state.kind === "error"
          ? state.message
          : state.kind === "verifying"
            ? "Payment received. Confirming your booking."
            : disabled
              ? "Complete your details to pay."
              : "UPI, cards, netbanking and wallets, through Razorpay."}
      </p>
    </div>
  );
}
