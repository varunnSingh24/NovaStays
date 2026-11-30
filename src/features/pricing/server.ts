import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { addDays, todayIST, type ISODate } from "@/lib/dates";
import { quote, type Quote, type QuoteError, type RatesInput, type TaxSlab } from "./quote";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A unit's rate plan as the pricing function takes it. Cached until its pricing changes. */
export async function loadRates(unitId: string): Promise<RatesInput | null> {
  "use cache";
  cacheLife("max");
  cacheTag("units", `unit:${unitId}`);
  const u = await db.unit.findUnique({
    where: { id: unitId },
    select: { baseGuests: true, maxGuests: true, ratePlan: { include: { seasons: true } } },
  });
  const p = u?.ratePlan;
  if (!u || !p) return null;
  return {
    baseNightlyPaise: p.baseNightlyPaise,
    weekendNightlyPaise: p.weekendNightlyPaise,
    weekendNights: p.weekendNights,
    minNights: p.minNights,
    maxNights: p.maxNights,
    cleaningFeePaise: p.cleaningFeePaise,
    extraGuestPaise: p.extraGuestPaise,
    depositPaise: p.depositPaise,
    baseGuests: u.baseGuests,
    maxGuests: u.maxGuests,
    seasons: p.seasons.map((s) => ({
      name: s.name,
      startDate: iso(s.startDate),
      endDate: iso(s.endDate),
      nightlyPaise: s.nightlyPaise,
      weekendNightlyPaise: s.weekendNightlyPaise,
      minNights: s.minNights,
      priority: s.priority,
    })),
  };
}

/** GST slabs. Cached; tax-rule edits (Phase 7) revalidate "tax". */
export async function loadTaxSlabs(): Promise<TaxSlab[]> {
  "use cache";
  cacheLife("max");
  cacheTag("tax");
  const rows = await db.taxRule.findMany({ orderBy: [{ effectiveFrom: "desc" }, { minTariffPaise: "asc" }] });
  return rows.map((t) => ({
    name: t.name,
    minTariffPaise: t.minTariffPaise,
    maxTariffPaise: t.maxTariffPaise,
    rateBps: t.rateBps,
    effectiveFrom: iso(t.effectiveFrom),
    effectiveTo: t.effectiveTo ? iso(t.effectiveTo) : null,
  }));
}

export type DateRange = { from: ISODate; to: ISODate }; // to exclusive

/**
 * Nights that can't be booked for a unit in [from, to): live bookings (an
 * unexpired hold, confirmed, checked in) and owner blocks, merged. Never cached,
 * and never says why (no guest data leaves this function).
 */
export async function unavailableNights(unitId: string, from: ISODate, to: ISODate): Promise<DateRange[]> {
  const rows = await db.$queryRaw<{ s: Date; e: Date }[]>`
    SELECT lower(b.stay) AS s, upper(b.stay) AS e FROM "Booking" b
    WHERE b."unitId" = ${unitId}
      AND b.stay && daterange(${from}::date, ${to}::date, '[)')
      AND (b.status IN ('CONFIRMED', 'CHECKED_IN') OR (b.status = 'HELD' AND b."holdExpiresAt" > now()))
    UNION ALL
    SELECT lower(k.stay), upper(k.stay) FROM "BlockedDate" k
    WHERE k."unitId" = ${unitId} AND k.stay && daterange(${from}::date, ${to}::date, '[)')
    ORDER BY 1`;
  return mergeRanges(rows.map((r) => ({ from: iso(r.s), to: iso(r.e) })));
}

/** Merge overlapping or touching [from, to) ranges. Input sorted by `from`. */
export function mergeRanges(ranges: DateRange[]): DateRange[] {
  const out: DateRange[] = [];
  for (const r of [...ranges].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))) {
    const last = out.at(-1);
    if (last && r.from <= last.to) {
      if (r.to > last.to) last.to = r.to;
    } else out.push({ ...r });
  }
  return out;
}

/** A unit a guest can price: published, or hidden (bookable by link). */
async function bookableUnit(slug: string) {
  return db.unit.findFirst({ where: { slug, deletedAt: null, status: { in: ["PUBLISHED", "HIDDEN"] } }, select: { id: true } });
}

export type StayQuote = Quote | QuoteError | { ok: false; reason: "UNAVAILABLE" | "NOT_FOUND" | "PAST"; message: string };

/** The server's price for a stay, after checking the dates are free. The only price a guest is ever shown or charged. */
export async function quoteResidence(input: { slug: string; from: ISODate; to: ISODate; guests: number }): Promise<StayQuote> {
  const unit = await bookableUnit(input.slug);
  if (!unit) return { ok: false, reason: "NOT_FOUND", message: "This residence isn't taking bookings." };
  if (input.from < todayIST()) return { ok: false, reason: "PAST", message: "Choose dates from today onward." };
  const [rates, taxes] = await Promise.all([loadRates(unit.id), loadTaxSlabs()]);
  if (!rates) return { ok: false, reason: "NO_RATE", message: "These dates aren't priced yet. Please contact us." };
  const result = quote({ from: input.from, to: input.to, guests: input.guests, rates, taxes });
  if (!result.ok) return result;
  const taken = await unavailableNights(unit.id, input.from, input.to);
  if (taken.length) return { ok: false, reason: "UNAVAILABLE", message: "Some of those nights are taken. Try other dates." };
  return result;
}

/** What the booking calendar needs for one residence: taken nights and stay limits, a year ahead. */
export async function residenceCalendar(slug: string, from = todayIST(), days = 400) {
  const unit = await bookableUnit(slug);
  if (!unit) return null;
  const to = addDays(from, days);
  const [rates, unavailable] = await Promise.all([loadRates(unit.id), unavailableNights(unit.id, from, to)]);
  return {
    from,
    to,
    unavailable,
    minNights: rates?.minNights ?? 1,
    maxNights: rates?.maxNights ?? null,
    maxGuests: rates?.maxGuests ?? 1,
    // Seasons with a longer minimum stay, so the calendar can explain a refusal before asking the server.
    seasonMinimums: (rates?.seasons ?? []).filter((s) => s.minNights != null && s.endDate > from).map((s) => ({ from: s.startDate, to: s.endDate, minNights: s.minNights! })),
  };
}
