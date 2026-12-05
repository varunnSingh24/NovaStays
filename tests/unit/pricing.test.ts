/**
 * Pricing (docs/PLAN.md §6.2). Every expected amount below is worked by hand
 * in the comments. 2027-01-01 is a Friday.
 */
import { describe, expect, it } from "vitest";
import { allocate, minNightsFor, quote, seasonFor, type Quote, type RatesInput, type Season, type TaxSlab } from "@/features/pricing/quote";
import { weekday } from "@/lib/dates";

const rs = (r: number) => r * 100; // rupees → paise

const SLABS: TaxSlab[] = [
  { name: "GST 5%", minTariffPaise: 0, maxTariffPaise: rs(7500), rateBps: 500, effectiveFrom: "2025-09-22", effectiveTo: null },
  { name: "GST 18%", minTariffPaise: rs(7500) + 1, maxTariffPaise: null, rateBps: 1800, effectiveFrom: "2025-09-22", effectiveTo: null },
];

const plan = (o: Partial<RatesInput> = {}): RatesInput => ({
  baseNightlyPaise: rs(6000),
  weekendNightlyPaise: null,
  weekendNights: [5, 6],
  minNights: 1,
  maxNights: null,
  cleaningFeePaise: 0,
  extraGuestPaise: 0,
  depositPaise: 0,
  baseGuests: 2,
  maxGuests: 4,
  seasons: [],
  ...o,
});

const ok = (q: ReturnType<typeof quote>): Quote => {
  if (!q.ok) throw new Error(`expected a quote, got ${q.reason}: ${q.message}`);
  return q;
};
const line = (q: Quote, kind: string) => q.lines.filter((l) => l.kind === kind);

it("calendar anchor: 1 Jan 2027 is a Friday", () => {
  expect(weekday("2027-01-01")).toBe(5);
});

describe("nights and rates", () => {
  it("three weekday nights at one rate, GST 5%", () => {
    // Mon, Tue, Wed nights × ₹6,000 = ₹18,000. 5% → CGST 2.5% = ₹450, SGST ₹450.
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-07", guests: 2, rates: plan(), taxes: SLABS }));
    expect(q.nights).toBe(3);
    expect(q.accommodationPaise).toBe(rs(18000));
    expect(q.cgstPaise).toBe(rs(450));
    expect(q.sgstPaise).toBe(rs(450));
    expect(q.totalPaise).toBe(rs(18900));
    expect(line(q, "NIGHTS")).toEqual([{ kind: "NIGHTS", label: "3 nights × ₹6,000", qty: 3, unitPaise: rs(6000), totalPaise: rs(18000) }]);
    expect(line(q, "CGST")[0].label).toBe("CGST 2.5%");
  });

  it("weekend nights take the weekend rate, and each night gets its own GST slab", () => {
    // Thu ₹7,000 (≤ ₹7,500 → 5%), Fri + Sat ₹8,000 (> ₹7,500 → 18%).
    // 5% on ₹7,000 → CGST ₹175 + SGST ₹175. 18% on ₹16,000 → CGST ₹1,440 + SGST ₹1,440.
    const q = ok(quote({ from: "2027-01-07", to: "2027-01-10", guests: 2, rates: plan({ baseNightlyPaise: rs(7000), weekendNightlyPaise: rs(8000) }), taxes: SLABS }));
    expect(q.perNight.map((n) => [n.date, n.ratePaise, n.weekend, n.slabBps])).toEqual([
      ["2027-01-07", rs(7000), false, 500],
      ["2027-01-08", rs(8000), true, 1800],
      ["2027-01-09", rs(8000), true, 1800],
    ]);
    expect(line(q, "NIGHTS").map((l) => l.label)).toEqual(["1 night × ₹7,000", "2 weekend nights × ₹8,000"]);
    expect(q.taxPaise).toBe(rs(350 + 2880));
    expect(q.totalPaise).toBe(rs(23000 + 3230));
  });

  it("with no weekend rate, weekend nights cost the base rate", () => {
    const q = ok(quote({ from: "2027-01-08", to: "2027-01-10", guests: 2, rates: plan(), taxes: SLABS }));
    expect(q.accommodationPaise).toBe(rs(12000));
  });

  it("respects a custom weekend definition (e.g. Saturday night only)", () => {
    const q = ok(quote({ from: "2027-01-08", to: "2027-01-10", guests: 2, rates: plan({ weekendNightlyPaise: rs(7000), weekendNights: [6] }), taxes: SLABS }));
    expect(q.perNight.map((n) => n.ratePaise)).toEqual([rs(6000), rs(7000)]);
  });
});

describe("seasons", () => {
  const diwali: Season = { name: "Diwali", startDate: "2027-10-27", endDate: "2027-11-03", nightlyPaise: rs(9000), weekendNightlyPaise: null, minNights: 3, priority: 10 };
  const winter: Season = { name: "Winter", startDate: "2027-10-01", endDate: "2028-01-01", nightlyPaise: rs(7000), weekendNightlyPaise: rs(7500), minNights: null, priority: 1 };

  it("the highest-priority season covering a night prices it; end date is exclusive", () => {
    expect(seasonFor("2027-10-30", [winter, diwali])?.name).toBe("Diwali");
    expect(seasonFor("2027-11-03", [winter, diwali])?.name).toBe("Winter");
    expect(seasonFor("2027-09-30", [winter, diwali])).toBeNull();
  });

  it("ties go to the most recently started season", () => {
    const a = { ...winter, name: "A", priority: 5 };
    const b = { ...winter, name: "B", priority: 5, startDate: "2027-10-15" };
    expect(seasonFor("2027-10-20", [a, b])?.name).toBe("B");
  });

  it("a season's weekday rate also prices its weekend nights when it has no weekend rate", () => {
    // Fri 29 Oct and Sat 30 Oct 2027 are inside Diwali (no weekend rate): ₹9,000 each, not the plan's weekend rate.
    const q = ok(quote({ from: "2027-10-29", to: "2027-11-01", guests: 2, rates: plan({ weekendNightlyPaise: rs(12000), seasons: [winter, diwali] }), taxes: SLABS }));
    expect(q.perNight.map((n) => n.ratePaise)).toEqual([rs(9000), rs(9000), rs(9000)]);
    expect(line(q, "NIGHTS")[0].label).toBe("2 weekend Diwali nights × ₹9,000");
  });

  it("a stay that only touches a season must meet that season's minimum", () => {
    const rates = plan({ seasons: [winter, diwali] });
    expect(minNightsFor("2027-10-25", "2027-10-28", rates)).toBe(3); // the night of the 27th is in Diwali
    expect(minNightsFor("2027-10-24", "2027-10-27", rates)).toBe(1); // checks out the day Diwali starts
    const q = quote({ from: "2027-10-26", to: "2027-10-28", guests: 2, rates, taxes: SLABS });
    expect(q).toMatchObject({ ok: false, reason: "MIN_NIGHTS", minNights: 3 });
  });
});

describe("guests and fees", () => {
  it("extra guests are charged per guest per night; cleaning once; fees take the stay's slab", () => {
    // 2 weekday nights × ₹6,000 = ₹12,000. 2 extra guests × 2 nights × ₹1,500 = ₹6,000. Cleaning ₹2,000.
    // All at 5%: (12,000 + 6,000 + 2,000) × 2.5% = ₹500 CGST + ₹500 SGST.
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-06", guests: 4, rates: plan({ extraGuestPaise: rs(1500), cleaningFeePaise: rs(2000) }), taxes: SLABS }));
    expect(q.feesPaise).toBe(rs(8000));
    expect(line(q, "EXTRA_GUESTS")[0]).toMatchObject({ label: "2 extra guests × 2 nights × ₹1,500", qty: 4, totalPaise: rs(6000) });
    expect(line(q, "CLEANING")[0].totalPaise).toBe(rs(2000));
    expect(q.taxPaise).toBe(rs(1000));
    expect(q.totalPaise).toBe(rs(21000));
  });

  it("no extra-guest fee up to the base guest count", () => {
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan({ extraGuestPaise: rs(1500) }), taxes: SLABS }));
    expect(line(q, "EXTRA_GUESTS")).toEqual([]);
  });

  it("in a stay mixing slabs, fees are taxed at the highest slab used", () => {
    // Thu ₹7,000 (5%), Fri ₹8,000 (18%), cleaning ₹1,000 → taxed at 18%.
    // 5%: ₹7,000 → ₹175 + ₹175. 18%: ₹9,000 → ₹810 + ₹810.
    const q = ok(quote({ from: "2027-01-07", to: "2027-01-09", guests: 2, rates: plan({ baseNightlyPaise: rs(7000), weekendNightlyPaise: rs(8000), cleaningFeePaise: rs(1000) }), taxes: SLABS }));
    expect(q.taxPaise).toBe(rs(350 + 1620));
  });

  it("too many guests", () => {
    expect(quote({ from: "2027-01-04", to: "2027-01-05", guests: 5, rates: plan(), taxes: SLABS })).toMatchObject({ ok: false, reason: "TOO_MANY_GUESTS" });
    expect(quote({ from: "2027-01-04", to: "2027-01-05", guests: 0, rates: plan(), taxes: SLABS })).toMatchObject({ ok: false, reason: "TOO_MANY_GUESTS" });
  });

  it("a refundable deposit is added untaxed", () => {
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan({ depositPaise: rs(5000) }), taxes: SLABS }));
    expect(q.taxPaise).toBe(rs(300));
    expect(q.totalPaise).toBe(rs(6000 + 300 + 5000));
    expect(line(q, "DEPOSIT")[0].label).toBe("Refundable security deposit");
  });
});

describe("coupons", () => {
  const ten = { code: "QUIET10", kind: "PERCENT" as const, value: 1000, maxDiscountPaise: null, minNights: null, minSubtotalPaise: null };

  it("a percentage applies to the nights only, not fees", () => {
    // Nights ₹12,000 → 10% = ₹1,200. Cleaning ₹2,000 untouched. Taxable ₹12,800 at 5% → ₹320 + ₹320.
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-06", guests: 2, rates: plan({ cleaningFeePaise: rs(2000) }), taxes: SLABS, coupon: ten }));
    expect(q.discountPaise).toBe(rs(1200));
    expect(line(q, "DISCOUNT")[0]).toMatchObject({ label: "Offer QUIET10", totalPaise: -rs(1200) });
    expect(q.subtotalPaise).toBe(rs(12800));
    expect(q.taxPaise).toBe(rs(640));
    expect(q.totalPaise).toBe(rs(13440));
  });

  it("the cap limits a percentage; a flat amount never exceeds the nights", () => {
    expect(ok(quote({ from: "2027-01-04", to: "2027-01-06", guests: 2, rates: plan(), taxes: SLABS, coupon: { ...ten, maxDiscountPaise: rs(500) } })).discountPaise).toBe(rs(500));
    const flat = { ...ten, kind: "FLAT" as const, value: rs(50000) };
    expect(ok(quote({ from: "2027-01-04", to: "2027-01-06", guests: 2, rates: plan(), taxes: SLABS, coupon: flat })).discountPaise).toBe(rs(12000));
  });

  it("a discount can move a night into a lower GST slab", () => {
    // Fri night ₹8,000 − 10% = ₹7,200 ≤ ₹7,500 → 5% instead of 18%.
    const q = ok(quote({ from: "2027-01-08", to: "2027-01-09", guests: 2, rates: plan({ weekendNightlyPaise: rs(8000) }), taxes: SLABS, coupon: ten }));
    expect(q.perNight[0]).toMatchObject({ discountPaise: rs(800), slabBps: 500 });
    expect(q.taxPaise).toBe(rs(360)); // 5% of ₹7,200
  });

  it("coupon conditions", () => {
    expect(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan(), taxes: SLABS, coupon: { ...ten, minNights: 3 } })).toMatchObject({ ok: false, reason: "COUPON_MIN_NIGHTS" });
    expect(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan(), taxes: SLABS, coupon: { ...ten, minSubtotalPaise: rs(10000) } })).toMatchObject({ ok: false, reason: "COUPON_MIN_SUBTOTAL" });
  });
});

describe("rounding and limits", () => {
  it("each tax line rounds half-up to the paisa", () => {
    // ₹1,000.20 × 2.5% = 2,500.5 paise → 2,501 per line.
    const q = ok(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan({ baseNightlyPaise: 100_020 }), taxes: SLABS }));
    expect(q.cgstPaise).toBe(2501);
    expect(q.sgstPaise).toBe(2501);
  });

  it("the total always equals the sum of its lines", () => {
    const q = ok(quote({ from: "2027-01-07", to: "2027-01-12", guests: 3, rates: plan({ baseNightlyPaise: 733_333, weekendNightlyPaise: 811_111, extraGuestPaise: 99_999, cleaningFeePaise: 150_050, depositPaise: 500_000 }), taxes: SLABS, coupon: { code: "X", kind: "PERCENT", value: 777, maxDiscountPaise: null, minNights: null, minSubtotalPaise: null } }));
    expect(q.lines.reduce((a, l) => a + l.totalPaise, 0)).toBe(q.totalPaise);
    expect(q.perNight.reduce((a, n) => a + n.discountPaise, 0)).toBe(q.discountPaise);
  });

  it("minimum and maximum stay, invalid dates, unpriced, untaxed", () => {
    const base = { guests: 2, taxes: SLABS };
    expect(quote({ ...base, from: "2027-01-04", to: "2027-01-05", rates: plan({ minNights: 2 }) })).toMatchObject({ ok: false, reason: "MIN_NIGHTS", minNights: 2 });
    expect(quote({ ...base, from: "2027-01-04", to: "2027-01-10", rates: plan({ maxNights: 5 }) })).toMatchObject({ ok: false, reason: "MAX_NIGHTS", maxNights: 5 });
    expect(quote({ ...base, from: "2027-01-05", to: "2027-01-05", rates: plan() })).toMatchObject({ ok: false, reason: "INVALID_DATES" });
    expect(quote({ ...base, from: "2027-01-05", to: "2027-01-04", rates: plan() })).toMatchObject({ ok: false, reason: "INVALID_DATES" });
    expect(quote({ ...base, from: "2027-01-05", to: "2028-02-05", rates: plan() })).toMatchObject({ ok: false, reason: "MAX_NIGHTS", maxNights: 365 });
    expect(quote({ ...base, from: "2027-01-04", to: "2027-01-05", rates: plan({ baseNightlyPaise: 0 }) })).toMatchObject({ ok: false, reason: "NO_RATE" });
    expect(quote({ ...base, taxes: [], from: "2027-01-04", to: "2027-01-05", rates: plan() })).toMatchObject({ ok: false, reason: "NO_TAX_RULE" });
  });

  it("a tax rule only applies on and after its start date, and before its end date", () => {
    const later: TaxSlab[] = [{ ...SLABS[0], effectiveFrom: "2027-01-05", maxTariffPaise: null }];
    expect(quote({ from: "2027-01-04", to: "2027-01-05", guests: 2, rates: plan(), taxes: later })).toMatchObject({ ok: false, reason: "NO_TAX_RULE" });
    expect(quote({ from: "2027-01-05", to: "2027-01-06", guests: 2, rates: plan(), taxes: later }).ok).toBe(true);
    const ended: TaxSlab[] = [{ ...SLABS[0], maxTariffPaise: null, effectiveTo: "2027-01-05" }];
    expect(quote({ from: "2027-01-05", to: "2027-01-06", guests: 2, rates: plan(), taxes: ended })).toMatchObject({ ok: false, reason: "NO_TAX_RULE" });
  });

  it("allocate splits exactly, in proportion", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1000, [700, 800, 800]).reduce((a, b) => a + b, 0)).toBe(1000);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
  });
});
