"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { formatDate, type ISODate } from "@/lib/dates";
import type { Range } from "@/ui/range-calendar";
import { Button } from "@/ui/primitives";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

type Fail = { ok: false; reason: string; message: string; next?: { from: ISODate; to: ISODate } | null };

/**
 * Reserve: holds the dates for 15 minutes (POST /api/holds) and continues to
 * checkout. If someone else just took them, says so and offers the next free
 * dates of the same length in one tap.
 */
export function ReserveButton({ slug, range, guests, priced, onPick }: { slug: string; range: Range; guests: number; priced: boolean; onPick: (r: Range) => void }) {
  const router = useRouter();
  const id = useId();
  const [busy, start] = useTransition();
  const [fail, setFail] = useState<Fail | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const token = useTurnstile(box);
  const ready = Boolean(range.from && range.to && priced && (!SITE_KEY || token.value));

  const reserve = () =>
    start(async () => {
      setFail(null);
      const res = await fetch("/api/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, from: range.from, to: range.to, guests, turnstile: token.value }),
      }).catch(() => null);
      const data = res ? ((await res.json().catch(() => null)) as ({ ok: true; next: string } | Fail) | null) : null;
      if (data?.ok) return router.push(data.next);
      token.reset();
      setFail(data && !data.ok ? data : { ok: false, reason: "NETWORK", message: "We couldn't reach the server. Check your connection and try again." });
    });

  return (
    <div className="flex flex-col gap-3">
      {SITE_KEY ? <div ref={box} className="min-h-[65px]" /> : null}
      <Button variant="accent" type="button" disabled={!ready || busy} onClick={reserve} aria-describedby={`${id}-note`} data-cursor="book">
        {busy ? "Holding your dates…" : "Reserve"}
      </Button>
      <div id={`${id}-note`} aria-live="polite" className="text-small">
        {fail ? (
          <div className="flex flex-col gap-2">
            <p className="text-text">{fail.message}</p>
            {fail.next ? (
              <button type="button" className="label self-start text-accent underline-offset-4 hover:underline" onClick={() => { onPick({ from: fail.next!.from, to: fail.next!.to }); setFail(null); }}>
                Choose {formatDate(fail.next.from)} → {formatDate(fail.next.to)}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-muted">{range.from && range.to ? "We'll hold these dates for 15 minutes while you check out. Nothing is charged yet." : "Choose your dates to reserve."}</p>
        )}
      </div>
    </div>
  );
}

type TurnstileApi = { render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void; "expired-callback": () => void; theme: string }) => string; reset: (id: string) => void };

/** Cloudflare Turnstile, only when a site key is configured. */
function useTurnstile(ref: React.RefObject<HTMLDivElement | null>) {
  const widget = useRef<string | null>(null);
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    if (!SITE_KEY || !ref.current) return;
    const el = ref.current;
    const render = () => {
      const ts = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (!ts || widget.current) return;
      widget.current = ts.render(el, { sitekey: SITE_KEY, theme: "dark", callback: setValue, "expired-callback": () => setValue(null) });
    };
    if ((window as unknown as { turnstile?: unknown }).turnstile) render();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = render;
      document.head.appendChild(s);
    }
  }, [ref]);
  return {
    value,
    reset: () => {
      setValue(null);
      const ts = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (ts && widget.current) ts.reset(widget.current);
    },
  };
}
