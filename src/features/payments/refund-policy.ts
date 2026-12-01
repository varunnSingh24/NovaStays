/**
 * How much a guest gets back when they cancel (docs/PLAN.md §6.6). Pure: the
 * booking's frozen lines and policy snapshot in, paise out, with the working
 * shown (stored on the Refund row as `computation`).
 *
 *  • Hours before check-in are counted to the check-in TIME on the check-in
 *    date, in India time (a 2 pm check-in on 10 May is 08:30 UTC).
 *  • The first rule (largest threshold first) whose threshold the guest is
 *    still ahead of sets the percentage. No matching rule → 0%.
 *  • The percentage applies to the stay: nights + extra guests, less any
 *    offer, plus the GST on them.
 *  • Cleaning and its GST come back in full if the policy refunds fees
 *    (nothing has been cleaned yet), otherwise not at all.
 *  • The refundable deposit always comes back in full.
 *  • Never more than was paid.
 */
import type { LineItem } from "@/features/pricing/quote";

export type RefundRule = { minHoursBeforeCheckIn: number; refundPercent: number };
export type RefundPolicy = { rules: RefundRule[]; refundsFees: boolean; checkInTime: string };

export type RefundComputation = {
  hoursBeforeCheckIn: number;
  rule: RefundRule | null;
  percent: number;
  stayPaise: number; // nights + extra guests − offer + their GST
  stayRefundPaise: number;
  feesPaise: number; // cleaning + its GST
  feesRefundPaise: number;
  depositPaise: number;
  paidPaise: number;
  refundPaise: number;
};

const IST_OFFSET_MINUTES = 330;
const roundHalfUp = (x: number) => Math.floor(x + 0.5);

/** The instant check-in opens, as a Date: `date` at `time` in India. */
export function checkInInstant(checkIn: string, time: string) {
  const [h, m] = (time || "14:00").split(":").map(Number);
  return new Date(Date.parse(`${checkIn}T00:00:00Z`) + ((h || 0) * 60 + (m || 0) - IST_OFFSET_MINUTES) * 60_000);
}

/** A tax line's rate in basis points: from the line, or its label ("CGST 9%") for bookings made before rates were stored. */
function lineRate(l: LineItem) {
  if (typeof l.rateBps === "number") return l.rateBps;
  const m = /([\d.]+)\s*%/.exec(l.label);
  return m ? Math.round(Number(m[1]) * 100) : 0;
}

/**
 * Splits a booking's money into what the policy treats differently. Fees
 * were taxed at the highest slab of the stay; the stay's tax is whatever's
 * left of the total tax, so the parts always add up to the paise charged.
 */
export function components(lines: LineItem[]) {
  const sum = (kinds: LineItem["kind"][]) => lines.filter((l) => kinds.includes(l.kind)).reduce((s, l) => s + l.totalPaise, 0);
  const taxLines = lines.filter((l) => l.kind === "CGST" || l.kind === "SGST");
  const tax = taxLines.reduce((s, l) => s + l.totalPaise, 0);
  const halfRate = Math.max(0, ...taxLines.map(lineRate)); // CGST rate = SGST rate = half the slab
  const cleaning = sum(["CLEANING"]);
  const cleaningTax = cleaning && halfRate ? 2 * roundHalfUp((cleaning * halfRate) / 10_000) : 0;
  const stayNet = sum(["NIGHTS", "EXTRA_GUESTS", "DISCOUNT"]);
  return {
    stayPaise: stayNet + (tax - cleaningTax),
    feesPaise: cleaning + cleaningTax,
    depositPaise: sum(["DEPOSIT"]),
  };
}

export function refundFor(input: { lines: LineItem[]; checkIn: string; policy: RefundPolicy; paidPaise: number; now: Date }): RefundComputation {
  const start = checkInInstant(input.checkIn, input.policy.checkInTime);
  const hours = (start.getTime() - input.now.getTime()) / 3_600_000;
  const rules = [...input.policy.rules].sort((a, b) => b.minHoursBeforeCheckIn - a.minHoursBeforeCheckIn);
  const rule = rules.find((r) => hours >= r.minHoursBeforeCheckIn) ?? null;
  const percent = Math.min(100, Math.max(0, rule?.refundPercent ?? 0));

  const c = components(input.lines);
  const stayRefundPaise = roundHalfUp((c.stayPaise * percent) / 100);
  const feesRefundPaise = input.policy.refundsFees ? c.feesPaise : 0;
  const refundPaise = Math.max(0, Math.min(input.paidPaise, stayRefundPaise + feesRefundPaise + c.depositPaise));
  return {
    hoursBeforeCheckIn: Math.floor(hours * 10) / 10,
    rule,
    percent,
    stayPaise: c.stayPaise,
    stayRefundPaise,
    feesPaise: c.feesPaise,
    feesRefundPaise,
    depositPaise: c.depositPaise,
    paidPaise: input.paidPaise,
    refundPaise,
  };
}

/** Plain-language summary for the guest: "50% of the stay and the cleaning fee, with GST, plus the deposit." */
export function describeRefund(c: RefundComputation) {
  const taxed: string[] = [];
  if (c.percent > 0) taxed.push(c.percent === 100 ? "the full stay" : `${c.percent}% of the stay`);
  if (c.feesRefundPaise) taxed.push("the cleaning fee");
  if (!taxed.length && !c.depositPaise) return "No refund under this booking's cancellation policy.";
  if (!taxed.length) return "The deposit is refunded. The stay isn't, under this booking's cancellation policy.";
  return `You get back ${taxed.join(" and ")}, with GST${c.depositPaise ? ", plus the deposit" : ""}.`;
}
