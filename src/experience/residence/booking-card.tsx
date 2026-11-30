"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { LineItem } from "@/features/pricing/quote";
import type { PublicContact } from "@/features/site/data";
import { formatDate, isISODate, nightsBetween, todayIST, type ISODate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { GuestStepper, RangeCalendar, type Range } from "@/ui/range-calendar";
import { Button, cx } from "@/ui/primitives";
import { useExperience } from "../core/experience";

type Calendar = {
  unavailable: { from: ISODate; to: ISODate }[];
  minNights: number;
  maxNights: number | null;
  maxGuests: number;
  seasonMinimums: { from: ISODate; to: ISODate; minNights: number }[];
};

type QuoteOk = { ok: true; nights: number; lines: LineItem[]; totalPaise: number; taxPaise: number; depositPaise: number };
type QuoteFail = { ok: false; reason: string; message: string; minNights?: number };
type QuoteResult = { key: string; result: QuoteOk | QuoteFail };

type Props = {
  slug: string;
  name: string;
  maxGuests: number;
  fromNightlyPaise: number;
  minNights: number;
  contact: PublicContact;
};

/** true / false once known on the client; null while rendering on the server. */
function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 1024px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => null,
  );
}

/** Dates and guests from the URL (/stay links here with them), validated. */
function useInitialStay(maxGuests: number) {
  const q = useSearchParams();
  return useMemo(() => {
    const from = q.get("from");
    const to = q.get("to");
    const g = Number(q.get("guests"));
    const ok = isISODate(from) && isISODate(to) && from >= todayIST() && to > from;
    return {
      range: (ok ? { from, to } : { from: null, to: null }) as Range,
      guests: Number.isInteger(g) && g >= 1 ? Math.min(g, maxGuests) : Math.min(2, maxGuests),
    };
  }, [q, maxGuests]);
}

/**
 * The booking card: dates (taken nights disabled), guests, and the live price,
 * always computed by the server. Desktop: sticky in the right column. Phones:
 * a bar at the bottom that opens the same card as a sheet.
 */
export function BookingCard(props: Props) {
  const initial = useInitialStay(props.maxGuests);
  const [range, setRange] = useState<Range>(initial.range);
  const [guests, setGuests] = useState(initial.guests);
  const [cal, setCal] = useState<Calendar | null>(null);
  const [calError, setCalError] = useState(false);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [sheet, setSheet] = useState(false);
  const desktop = useIsDesktop();

  // Taken nights, a year ahead. Live (never cached): refreshed each visit.
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/residences/${encodeURIComponent(props.slug)}/calendar`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((c: Calendar) => setCal(c))
      .catch((e: Error) => e.name !== "AbortError" && setCalError(true));
    return () => ctl.abort();
  }, [props.slug]);

  // The server's price for the current choice. Stale answers are ignored by key.
  const key = range.from && range.to ? `${range.from}|${range.to}|${guests}` : null;
  useEffect(() => {
    if (!key) return;
    const ctl = new AbortController();
    const [from, to] = key.split("|");
    fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: props.slug, from, to, guests }),
      signal: ctl.signal,
    })
      .then((r) => r.json())
      .then((result: QuoteOk | QuoteFail) => setQuote({ key, result }))
      .catch((e: Error) => e.name !== "AbortError" && setQuote({ key, result: { ok: false, reason: "NETWORK", message: "We couldn't reach the server. Check your connection and try again." } }));
    return () => ctl.abort();
  }, [key, guests, props.slug]);

  const current = key && quote?.key === key ? quote.result : null;
  const loading = Boolean(key) && !current;

  const taken = (d: ISODate) => Boolean(cal?.unavailable.some((r) => d >= r.from && d < r.to));
  const minFor = (from: ISODate) => Math.max(cal?.minNights ?? props.minNights, ...(cal?.seasonMinimums ?? []).filter((s) => from >= s.from && from < s.to).map((s) => s.minNights));

  const body = (
    <CardBody
      {...props}
      range={range}
      setRange={setRange}
      guests={guests}
      setGuests={setGuests}
      maxGuests={cal?.maxGuests ?? props.maxGuests}
      taken={taken}
      minFor={minFor}
      calReady={Boolean(cal)}
      calError={calError}
      loading={loading}
      quote={current}
    />
  );

  // One card, for the layout in use: a phone never builds the hidden desktop card, and vice versa.
  return (
    <>
      {desktop !== false ? (
        // Desktop: in the right column, sticky. (On the server, an empty frame of the same size.)
        <aside aria-label={`Book ${props.name}`} className="hidden h-full lg:block">
          <div className="sticky top-24 min-h-[30rem] border border-ink-line bg-ink-soft/80 p-7 backdrop-blur-sm">{desktop ? body : null}</div>
        </aside>
      ) : null}

      {/* Phones and tablets: a bar, and the card as a bottom sheet. */}
      {desktop !== true ? <MobileBar {...props} range={range} quote={current} onOpen={() => setSheet(true)} /> : null}
      {sheet && desktop === false ? <Sheet title={`Book ${props.name}`} onClose={() => setSheet(false)}>{body}</Sheet> : null}
    </>
  );
}

function CardBody({
  fromNightlyPaise, contact, range, setRange, guests, setGuests, maxGuests, taken, minFor, calReady, calError, loading, quote,
}: Props & {
  range: Range;
  setRange: (r: Range) => void;
  guests: number;
  setGuests: (n: number) => void;
  taken: (d: ISODate) => boolean;
  minFor: (from: ISODate) => number;
  calReady: boolean;
  calError: boolean;
  loading: boolean;
  quote: QuoteOk | QuoteFail | null;
}) {
  const [open, setOpen] = useState<"dates" | null>(range.from && range.to ? null : "dates");
  const id = useId();
  const nights = range.from && range.to ? nightsBetween(range.from, range.to) : 0;

  return (
    <div className="flex flex-col gap-6">
      <p className="flex items-baseline justify-between gap-4">
        {quote?.ok ? (
          <>
            <span className="display text-3xl tabular">{formatINR(quote.totalPaise)}</span>
            <span className="label text-stone">for {nights} night{nights === 1 ? "" : "s"}</span>
          </>
        ) : fromNightlyPaise > 0 ? (
          <>
            <span className="display text-3xl tabular">{formatINR(fromNightlyPaise)}</span>
            <span className="label text-stone">from, per night</span>
          </>
        ) : (
          <span className="label text-stone">Choose dates to see the price</span>
        )}
      </p>

      <div className="grid grid-cols-2 border border-ink-line">
        {(["from", "to"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-expanded={open === "dates"}
            aria-controls={`${id}-cal`}
            onClick={() => setOpen(open === "dates" ? null : "dates")}
            className={cx("flex flex-col gap-1 p-4 text-left hover:bg-bone/5", k === "to" && "border-l border-ink-line")}
          >
            <span className="label text-stone">{k === "from" ? "Check-in" : "Check-out"}</span>
            <span className={cx("tabular", range[k] ? "text-bone" : "text-stone")}>{range[k] ? formatDate(range[k]!, "short") : "Add date"}</span>
          </button>
        ))}
      </div>

      <div id={`${id}-cal`} hidden={open !== "dates"}>
        {calError ? (
          <p className="text-small text-danger" role="alert">We couldn&rsquo;t load the calendar. Reload the page to try again.</p>
        ) : (
          <div aria-busy={!calReady} className={cx(!calReady && "pointer-events-none opacity-50")}>
            <RangeCalendar
              months={1}
              value={range}
              isDisabled={taken}
              minNights={minFor}
              label="Choose your dates"
              onChange={(r) => {
                setRange(r);
                if (r.from && r.to) setOpen(null);
              }}
            />
          </div>
        )}
        {range.from || range.to ? (
          <button type="button" className="label mt-3 text-stone hover:text-bone" onClick={() => setRange({ from: null, to: null })}>
            Clear dates
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-4 border-y border-ink-line py-4">
        <span className="label text-stone">Guests</span>
        <GuestStepper value={guests} onChange={setGuests} max={maxGuests} />
      </div>

      <div aria-live="polite" aria-busy={loading} className="min-h-6">
        {loading ? <p className="label text-stone">Checking the price…</p> : null}
        {quote && !quote.ok ? <p className="text-small text-bone">{quote.message}</p> : null}
        {quote?.ok ? (
          <dl className="flex flex-col gap-2 text-small">
            {quote.lines.map((l, i) => (
              <div key={i} className={cx("flex justify-between gap-4", (l.kind === "CGST" || l.kind === "SGST") && "text-stone")}>
                <dt>{l.label}</dt>
                <dd className="tabular">{l.totalPaise < 0 ? `−${formatINR(-l.totalPaise)}` : formatINR(l.totalPaise)}</dd>
              </div>
            ))}
            <div className="mt-2 flex justify-between gap-4 border-t border-ink-line pt-3 text-bone">
              <dt className="label">Total</dt>
              <dd className="display text-2xl tabular">{formatINR(quote.totalPaise)}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <Button variant="brass" type="button" disabled aria-describedby={`${id}-soon`} data-cursor="book">
          Reserve
        </Button>
        <p id={`${id}-soon`} className="text-small text-stone">
          Online reservations open shortly.
          {contact.whatsapp || contact.email ? (
            <>
              {" "}Until then, write to us{" "}
              {contact.whatsapp ? (
                <a className="text-bone underline underline-offset-4 hover:text-brass" href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`} rel="noopener" target="_blank">
                  on WhatsApp
                </a>
              ) : null}
              {contact.whatsapp && contact.email ? " or " : null}
              {contact.email ? (
                <a className="text-bone underline underline-offset-4 hover:text-brass" href={`mailto:${contact.email}`}>
                  by email
                </a>
              ) : null}
              .
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}

function MobileBar({ fromNightlyPaise, range, quote, onOpen }: Props & { range: Range; quote: QuoteOk | QuoteFail | null; onOpen: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-line bg-ink/95 px-[var(--spacing-margin)] pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <div className="flex items-center justify-between gap-4">
        <p className="flex flex-col">
          {quote?.ok ? (
            <>
              <span className="display text-xl tabular">{formatINR(quote.totalPaise)}</span>
              <span className="label text-stone">{range.from && range.to ? `${formatDate(range.from)} → ${formatDate(range.to)}` : ""}</span>
            </>
          ) : fromNightlyPaise > 0 ? (
            <>
              <span className="display text-xl tabular">{formatINR(fromNightlyPaise)}</span>
              <span className="label text-stone">from, per night</span>
            </>
          ) : (
            <span className="label text-stone">Check availability</span>
          )}
        </p>
        <Button variant="brass" type="button" onClick={onOpen} className="min-h-11 px-6">
          {range.from && range.to ? "Review" : "Check dates"}
        </Button>
      </div>
    </div>
  );
}

/** Bottom sheet built on <dialog> (focus trap, Esc and inert page come from the browser). */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lenis } = useExperience();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    lenis?.stop();
    return () => lenis?.start();
  }, [lenis]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className="mt-auto mb-0 max-h-[92svh] w-full max-w-none overflow-y-auto border-t border-ink-line bg-ink-soft p-0 text-bone backdrop:bg-ink/70 lg:hidden"
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="flex flex-col gap-6 px-[var(--spacing-margin)] pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-lenis-prevent>
        <div className="flex items-center justify-between">
          <p className="label text-stone">{title}</p>
          <button type="button" className="label px-2 py-2 text-stone hover:text-bone" onClick={() => ref.current?.close()}>
            Close
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
