"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, addMonths, daysInMonth, formatDate, nightsBetween, startOfMonth, todayIST, weekday, type ISODate } from "@/lib/dates";
import { cx } from "./primitives";

export type Range = { from: ISODate | null; to: ISODate | null };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** Days of a month laid out in Monday-first weeks, padded with nulls. */
function weeks(lead: number, days: ISODate[]): (ISODate | null)[][] {
  const cells: (ISODate | null)[] = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/**
 * Date-range picker as an ARIA grid. Arrow keys move by day/week, PageUp/Down
 * by month, Home/End to week edges, Enter/Space to pick. First pick = check-in,
 * second = check-out. Disabled dates (booked, past) are announced and skipped.
 *
 * `isDisabled(d)` means the NIGHT of d can't be booked. So d can't be a check-in,
 * but it can be a check-out (leaving the morning someone else arrives). While
 * choosing check-out, dates past the next taken night, and dates too close for
 * the minimum stay, are disabled and say why.
 */
export function RangeCalendar({
  value,
  onChange,
  months = 2,
  isDisabled,
  minNights = 1,
  label = "Choose dates",
}: {
  value: Range;
  onChange: (r: Range) => void;
  months?: 1 | 2;
  isDisabled?: (d: ISODate) => boolean;
  /** A number, or per check-in date (seasons can ask for longer stays). */
  minNights?: number | ((checkIn: ISODate) => number);
  label?: string;
}) {
  const today = todayIST();
  const [view, setView] = useState(startOfMonth(value.from ?? today));
  const [focus, setFocus] = useState<ISODate>(value.from ?? today);
  const [hover, setHover] = useState<ISODate | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const taken = (d: ISODate) => d < today || Boolean(isDisabled?.(d));
  const picking = value.from && !value.to ? "to" : "from";
  const minFor = (from: ISODate) => (typeof minNights === "function" ? minNights(from) : minNights);
  // Choosing check-out: the latest possible check-out is the first taken night after check-in.
  let limit: ISODate | null = null;
  if (picking === "to" && value.from) {
    for (let x = addDays(value.from, 1), i = 0; i < 400; x = addDays(x, 1), i++) if (taken(x)) { limit = x; break; }
  }
  const min = value.from ? minFor(value.from) : 1;
  /** Why a date can't be picked right now, or null. */
  const why = (d: ISODate): string | null => {
    if (d < today) return "unavailable";
    if (picking === "to" && value.from && d > value.from) {
      if (limit && d > limit) return "unavailable";
      if (nightsBetween(value.from, d) < min) return `minimum stay ${min} nights`;
      return null;
    }
    return taken(d) ? "unavailable" : null;
  };
  const blocked = (d: ISODate) => why(d) !== null;

  function pick(d: ISODate) {
    if (blocked(d)) return;
    if (picking === "to" && value.from && d > value.from) onChange({ from: value.from, to: d });
    else onChange({ from: d, to: null });
  }

  function key(e: KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: ISODate | null = null;
    if (e.key in step) next = addDays(focus, step[e.key]);
    else if (e.key === "PageUp") next = addMonths(focus, -1).slice(0, 8) + focus.slice(8);
    else if (e.key === "PageDown") next = addMonths(focus, 1).slice(0, 8) + focus.slice(8);
    else if (e.key === "Home") next = addDays(focus, -((weekday(focus) + 6) % 7));
    else if (e.key === "End") next = addDays(focus, 6 - ((weekday(focus) + 6) % 7));
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return pick(focus);
    }
    if (!next) return;
    e.preventDefault();
    if (next.slice(8) > String(daysInMonth(next)).padStart(2, "0")) next = next.slice(0, 8) + String(daysInMonth(next)).padStart(2, "0");
    if (next < today) next = today;
    moved.current = true;
    setFocus(next);
    if (next < view || next >= addMonths(view, months)) setView(startOfMonth(next < view ? next : addMonths(next, 1 - months)));
  }

  useEffect(() => {
    if (!moved.current) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus, view]);

  const end = value.to ?? (picking === "to" ? hover : null);
  const inRange = (d: ISODate) => Boolean(value.from && end && d > value.from && d < end);

  return (
    <div className="flex flex-col gap-4" aria-label={label} role="group">
      <div className="flex items-center justify-between">
        <button type="button" className="label px-2 py-1 text-muted hover:text-text disabled:opacity-30" disabled={view <= startOfMonth(today)}
          onClick={() => setView(addMonths(view, -1))} aria-label="Previous month">
          ←
        </button>
        <p className="label text-muted" aria-live="polite">
          {value.from && value.to
            ? `${formatDate(value.from)} → ${formatDate(value.to)} · ${nightsBetween(value.from, value.to)} night${nightsBetween(value.from, value.to) > 1 ? "s" : ""}`
            : value.from
              ? min > 1 ? `Now choose check-out (at least ${min} nights)` : "Now choose check-out"
              : "Choose check-in"}
        </p>
        <button type="button" className="label px-2 py-1 text-muted hover:text-text" onClick={() => setView(addMonths(view, 1))} aria-label="Next month">
          →
        </button>
      </div>
      <div ref={grid} className={cx("grid gap-8", months === 2 && "md:grid-cols-2")} onKeyDown={key}>
        {Array.from({ length: months }, (_, m) => addMonths(view, m)).map((month, mi) => {
          const lead = (weekday(month) + 6) % 7;
          const n = daysInMonth(month);
          const days = Array.from({ length: n }, (_, i) => addDays(month, i));
          return (
            <div key={month} className={cx(mi === 1 && "hidden md:block")}>
              <p className="display mb-3 text-xl">{formatDate(month, "month")}</p>
              <div role="grid" aria-label={formatDate(month, "month")} className="grid grid-cols-7 gap-y-1 text-center">
                <div role="row" className="contents">
                  {WEEKDAYS.map((w) => (
                    <span key={w} role="columnheader" aria-label={w} className="label pb-2 text-[0.6rem] text-muted">
                      {w}
                    </span>
                  ))}
                </div>
                {weeks(lead, days).map((week, wi) => (
                  <div key={wi} role="row" className="contents">
                    {week.map((d, ci) => {
                      if (!d) return <span key={`e${ci}`} role="gridcell" aria-hidden />;
                      const reason = why(d);
                      const off = reason !== null;
                      const isFrom = d === value.from;
                      const isTo = d === value.to;
                      const sel = isFrom || isTo;
                      return (
                        <span key={d} role="gridcell" aria-selected={sel}>
                          <button
                            type="button"
                            data-date={d}
                            tabIndex={d === focus ? 0 : -1}
                            disabled={off}
                            aria-disabled={off}
                            aria-label={`${formatDate(d, "weekday-long")}${isFrom ? ", check-in" : isTo ? ", check-out" : ""}${reason ? `, ${reason}` : ""}`}
                            onClick={() => {
                              setFocus(d);
                              pick(d);
                            }}
                            onPointerEnter={() => setHover(d)}
                            onFocus={() => setHover(d)}
                            className={cx(
                              "tabular relative h-10 w-full text-small transition-colors",
                              off ? "cursor-not-allowed text-muted/30 line-through decoration-muted/30" : "text-text hover:bg-accent-deep/10",
                              inRange(d) && "bg-accent/15",
                              sel && "bg-accent text-base-raised hover:bg-accent-deep",
                              d === today && !sel && "underline decoration-accent underline-offset-4",
                            )}
                          >
                            {Number(d.slice(8))}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** − 2 guests + */
export function GuestStepper({ value, onChange, max }: { value: number; onChange: (n: number) => void; max: number }) {
  return (
    <div className="flex items-center gap-5" role="group" aria-label="Guests">
      <button type="button" aria-label="Fewer guests" disabled={value <= 1} onClick={() => onChange(value - 1)}
        className="size-10 rounded-full border border-text/25 text-text hover:border-text disabled:opacity-30">
        −
      </button>
      <output aria-live="polite" className="tabular min-w-20 text-center text-text">
        {value} guest{value > 1 ? "s" : ""}
      </output>
      <button type="button" aria-label="More guests" disabled={value >= max} onClick={() => onChange(value + 1)}
        className="size-10 rounded-full border border-text/25 text-text hover:border-text disabled:opacity-30">
        +
      </button>
    </div>
  );
}
