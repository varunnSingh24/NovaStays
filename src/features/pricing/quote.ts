/**
 * The price of a stay. Pure: the same inputs always give the same paise.
 * Server-only in practice (prices are never trusted from the client), but it
 * has no I/O so it's exhaustively unit-tested. Rules: docs/PLAN.md §6.2.
 *
 *  • Each night [checkIn, checkOut) is priced on its own: the highest-priority
 *    season covering it, then weekend or weekday rate.
 *  • Minimum stay = the largest of the rate plan's and every season the stay touches.
 *  • Extra guests: (guests − baseGuests) × fee × nights. Cleaning once.
 *  • A coupon discounts the accommodation (nights) only, capped, and is spread
 *    across nights in proportion to their rates.
 *  • GST: each night's slab comes from that night's tariff after discount.
 *    Fees (cleaning, extra guests) take the highest slab used by any night of
 *    the stay (composite supply; never under-collects). Always CGST + SGST
 *    (place of supply is the property). Rounded half-up per tax line.
 *    ⚑ Slabs and this fee rule are placeholders to confirm with your CA.
 *  • A refundable deposit, if the plan has one, is added untaxed.
 */
import { addDays, nightsBetween, weekday, type ISODate } from "@/lib/dates";
import { formatINR } from "@/lib/money";

export type Season = {
  name: string;
  startDate: ISODate; // first night
  endDate: ISODate; // exclusive
  nightlyPaise: number | null;
  weekendNightlyPaise: number | null;
  minNights: number | null;
  priority: number;
};

export type RatesInput = {
  baseNightlyPaise: number;
  weekendNightlyPaise: number | null;
  weekendNights: number[]; // JS weekday of the NIGHT (5 = Friday night)
  minNights: number;
  maxNights: number | null;
  cleaningFeePaise: number;
  extraGuestPaise: number; // per extra guest per night
  depositPaise: number;
  baseGuests: number;
  maxGuests: number;
  seasons: Season[];
};

export type TaxSlab = {
  name: string;
  minTariffPaise: number; // inclusive
  maxTariffPaise: number | null; // inclusive
  rateBps: number; // total GST, split equally into CGST and SGST
  effectiveFrom: ISODate;
  effectiveTo: ISODate | null; // exclusive
};

export type CouponInput = {
  code: string;
  kind: "PERCENT" | "FLAT";
  value: number; // bps for PERCENT, paise for FLAT
  maxDiscountPaise: number | null;
  minNights: number | null;
  minSubtotalPaise: number | null;
};

export type LineKind = "NIGHTS" | "EXTRA_GUESTS" | "CLEANING" | "DISCOUNT" | "CGST" | "SGST" | "DEPOSIT";
/** Tax lines carry their GST rate (rateBps) so refunds and invoices can split tax by component. */
export type LineItem = { kind: LineKind; label: string; qty: number; unitPaise: number; totalPaise: number; rateBps?: number };
export type Night = { date: ISODate; ratePaise: number; weekend: boolean; season: string | null; discountPaise: number; slabBps: number };

export type Quote = {
  ok: true;
  nights: number;
  guests: number;
  minNights: number;
  perNight: Night[];
  lines: LineItem[];
  accommodationPaise: number; // nights only, before discount
  feesPaise: number; // cleaning + extra guests
  discountPaise: number;
  subtotalPaise: number; // accommodation + fees − discount (taxable value)
  cgstPaise: number;
  sgstPaise: number;
  taxPaise: number;
  depositPaise: number;
  totalPaise: number; // what the guest pays
  coupon: string | null;
};

export type QuoteError = {
  ok: false;
  reason: "INVALID_DATES" | "MIN_NIGHTS" | "MAX_NIGHTS" | "TOO_MANY_GUESTS" | "NO_RATE" | "NO_TAX_RULE" | "COUPON_MIN_NIGHTS" | "COUPON_MIN_SUBTOTAL";
  message: string;
  minNights?: number;
  maxNights?: number;
};

/** Half-up rounding of a non-negative amount in paise (amounts here are never negative). */
const roundHalfUp = (x: number) => Math.floor(x + 0.5);

/** The season that prices a night: highest priority; ties go to the most recently started. */
export function seasonFor(date: ISODate, seasons: Season[]): Season | null {
  let best: Season | null = null;
  for (const s of seasons) {
    if (date < s.startDate || date >= s.endDate) continue;
    if (!best || s.priority > best.priority || (s.priority === best.priority && s.startDate > best.startDate)) best = s;
  }
  return best;
}

export function nightlyRate(date: ISODate, r: RatesInput): { ratePaise: number; weekend: boolean; season: Season | null } {
  const season = seasonFor(date, r.seasons);
  const weekend = r.weekendNights.includes(weekday(date));
  const ratePaise = weekend
    ? (season?.weekendNightlyPaise ?? season?.nightlyPaise ?? r.weekendNightlyPaise ?? r.baseNightlyPaise)
    : (season?.nightlyPaise ?? r.baseNightlyPaise);
  return { ratePaise, weekend, season };
}

/** Minimum stay for these dates: the largest of the plan's and every season the stay touches. */
export function minNightsFor(from: ISODate, to: ISODate, r: RatesInput): number {
  let min = r.minNights;
  for (const s of r.seasons) if (s.minNights != null && s.startDate < to && s.endDate > from) min = Math.max(min, s.minNights);
  return Math.max(1, min);
}

export function slabFor(tariffPaise: number, date: ISODate, slabs: TaxSlab[]): TaxSlab | null {
  return (
    slabs.find(
      (t) =>
        tariffPaise >= t.minTariffPaise &&
        (t.maxTariffPaise == null || tariffPaise <= t.maxTariffPaise) &&
        date >= t.effectiveFrom &&
        (t.effectiveTo == null || date < t.effectiveTo),
    ) ?? null
  );
}

/** Coupon discount on the accommodation subtotal, after its own conditions. */
function couponDiscount(c: CouponInput, nights: number, accommodationPaise: number): number | QuoteError {
  if (c.minNights != null && nights < c.minNights)
    return { ok: false, reason: "COUPON_MIN_NIGHTS", message: `${c.code} needs a stay of at least ${c.minNights} nights.` };
  if (c.minSubtotalPaise != null && accommodationPaise < c.minSubtotalPaise)
    return { ok: false, reason: "COUPON_MIN_SUBTOTAL", message: `${c.code} applies to stays of ${formatINR(c.minSubtotalPaise)} or more.` };
  const raw = c.kind === "PERCENT" ? roundHalfUp((accommodationPaise * c.value) / 10_000) : c.value;
  return Math.max(0, Math.min(raw, c.maxDiscountPaise ?? Infinity, accommodationPaise));
}

/** Split `total` across `weights` proportionally, in whole paise, summing exactly (largest remainder). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!total || !sum) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

const pct = (bps: number) => `${(bps / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function quote(input: { from: ISODate; to: ISODate; guests: number; rates: RatesInput; taxes: TaxSlab[]; coupon?: CouponInput | null }): Quote | QuoteError {
  const { from, to, guests, rates: r, taxes } = input;
  const nights = nightsBetween(from, to);
  if (!(nights >= 1)) return { ok: false, reason: "INVALID_DATES", message: "Choose a check-out date after check-in." };
  if (nights > 365) return { ok: false, reason: "MAX_NIGHTS", message: "Stays booked online are up to 365 nights. For longer, please contact us.", maxNights: 365 };
  if (!Number.isInteger(guests) || guests < 1 || guests > r.maxGuests)
    return { ok: false, reason: "TOO_MANY_GUESTS", message: `This residence sleeps up to ${plural(r.maxGuests, "guest")}.` };
  const minNights = minNightsFor(from, to, r);
  if (nights < minNights) return { ok: false, reason: "MIN_NIGHTS", message: `These dates need a stay of at least ${plural(minNights, "night")}.`, minNights };
  if (r.maxNights != null && nights > r.maxNights) return { ok: false, reason: "MAX_NIGHTS", message: `Stays here are up to ${plural(r.maxNights, "night")}.`, maxNights: r.maxNights };

  // Nights.
  const raw = Array.from({ length: nights }, (_, i) => {
    const date = addDays(from, i);
    return { date, ...nightlyRate(date, r) };
  });
  if (raw.some((n) => !(n.ratePaise > 0))) return { ok: false, reason: "NO_RATE", message: "These dates aren't priced yet. Please contact us." };
  const accommodationPaise = raw.reduce((a, n) => a + n.ratePaise, 0);

  // Coupon, spread over nights.
  let discountPaise = 0;
  if (input.coupon) {
    const d = couponDiscount(input.coupon, nights, accommodationPaise);
    if (typeof d !== "number") return d;
    discountPaise = d;
  }
  const perNightDiscount = allocate(discountPaise, raw.map((n) => n.ratePaise));

  // Slab per night, from the tariff after discount.
  const perNight: Night[] = [];
  for (const [i, n] of raw.entries()) {
    const tariff = n.ratePaise - perNightDiscount[i];
    const slab = slabFor(tariff, n.date, taxes);
    if (!slab) return { ok: false, reason: "NO_TAX_RULE", message: "Pricing for these dates isn't set up yet. Please contact us." };
    perNight.push({ date: n.date, ratePaise: n.ratePaise, weekend: n.weekend, season: n.season?.name ?? null, discountPaise: perNightDiscount[i], slabBps: slab.rateBps });
  }

  // Fees.
  const extraGuests = Math.max(0, guests - r.baseGuests);
  const extraPaise = extraGuests * r.extraGuestPaise * nights;
  const cleaningPaise = r.cleaningFeePaise;
  const feesPaise = extraPaise + cleaningPaise;
  const feeSlabBps = Math.max(...perNight.map((n) => n.slabBps));

  // Taxable value per GST rate, then CGST and SGST per rate (rounded per line).
  const base = new Map<number, number>();
  for (const n of perNight) base.set(n.slabBps, (base.get(n.slabBps) ?? 0) + n.ratePaise - n.discountPaise);
  if (feesPaise) base.set(feeSlabBps, (base.get(feeSlabBps) ?? 0) + feesPaise);

  const lines: LineItem[] = [];
  // Accommodation lines, grouped by identical rate (and season / weekend), in date order of first appearance.
  const groups = new Map<string, { label: string; qty: number; unit: number }>();
  for (const n of perNight) {
    const key = `${n.ratePaise}|${n.weekend}|${n.season ?? ""}`;
    const g = groups.get(key);
    if (g) g.qty++;
    else groups.set(key, { label: `${n.weekend ? "weekend " : ""}${n.season ? `${n.season} ` : ""}`, qty: 1, unit: n.ratePaise });
  }
  for (const g of groups.values()) {
    const kind = g.label.trim();
    lines.push({
      kind: "NIGHTS",
      label: `${g.qty} ${kind ? `${kind} ` : ""}night${g.qty === 1 ? "" : "s"} × ${formatINR(g.unit)}`,
      qty: g.qty,
      unitPaise: g.unit,
      totalPaise: g.qty * g.unit,
    });
  }
  if (extraPaise)
    lines.push({
      kind: "EXTRA_GUESTS",
      label: `${plural(extraGuests, "extra guest")} × ${plural(nights, "night")} × ${formatINR(r.extraGuestPaise)}`,
      qty: extraGuests * nights,
      unitPaise: r.extraGuestPaise,
      totalPaise: extraPaise,
    });
  if (cleaningPaise) lines.push({ kind: "CLEANING", label: "Cleaning", qty: 1, unitPaise: cleaningPaise, totalPaise: cleaningPaise });
  if (discountPaise) lines.push({ kind: "DISCOUNT", label: `Offer ${input.coupon!.code}`, qty: 1, unitPaise: -discountPaise, totalPaise: -discountPaise });

  let cgstPaise = 0;
  let sgstPaise = 0;
  for (const [bps, value] of [...base.entries()].sort((a, b) => a[0] - b[0])) {
    if (!bps || !value) continue;
    const half = roundHalfUp((value * bps) / 2 / 10_000);
    cgstPaise += half;
    sgstPaise += half;
    lines.push({ kind: "CGST", label: `CGST ${pct(bps / 2)}`, qty: 1, unitPaise: half, totalPaise: half, rateBps: bps / 2 });
    lines.push({ kind: "SGST", label: `SGST ${pct(bps / 2)}`, qty: 1, unitPaise: half, totalPaise: half, rateBps: bps / 2 });
  }

  const depositPaise = r.depositPaise;
  if (depositPaise) lines.push({ kind: "DEPOSIT", label: "Refundable security deposit", qty: 1, unitPaise: depositPaise, totalPaise: depositPaise });

  const subtotalPaise = accommodationPaise + feesPaise - discountPaise;
  const taxPaise = cgstPaise + sgstPaise;
  return {
    ok: true,
    nights,
    guests,
    minNights,
    perNight,
    lines,
    accommodationPaise,
    feesPaise,
    discountPaise,
    subtotalPaise,
    cgstPaise,
    sgstPaise,
    taxPaise,
    depositPaise,
    totalPaise: subtotalPaise + taxPaise + depositPaise,
    coupon: discountPaise ? input.coupon!.code : null,
  };
}
