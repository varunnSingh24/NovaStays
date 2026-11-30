/** Pricing form schema. The UI works in rupees, storage in paise. Pure. */
import { z } from "zod";

const rupees = z.number().int("Whole rupees").min(0).max(1_000_000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

export const pricingSchema = z
  .object({
    baseNightly: rupees,
    weekendNightly: rupees.nullable(),
    weekendNights: z.array(z.number().int().min(0).max(6)).max(7),
    minNights: z.number().int().min(1).max(60),
    maxNights: z.number().int().min(1).max(365).nullable(),
    cleaningFee: rupees,
    extraGuest: rupees,
    deposit: rupees,
    seasons: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(40),
            startDate: date,
            endDate: date, // exclusive: the first night NOT in the season
            nightly: rupees.nullable(),
            weekendNightly: rupees.nullable(),
            minNights: z.number().int().min(1).max(60).nullable(),
            priority: z.number().int().min(0).max(100),
          })
          .refine((s) => s.endDate > s.startDate, { message: "The season must end after it starts", path: ["endDate"] })
          .refine((s) => s.nightly != null || s.weekendNightly != null || s.minNights != null, {
            message: "Set a rate or a minimum stay",
            path: ["nightly"],
          }),
      )
      .max(40),
  })
  .refine((p) => p.maxNights == null || p.maxNights >= p.minNights, { message: "Longer than the minimum stay", path: ["maxNights"] });

export type PricingInput = z.infer<typeof pricingSchema>;

export const toPaise = (r: number | null) => (r == null ? null : Math.round(r * 100));
export const toRupees = (p: number | null) => (p == null ? null : Math.round(p / 100));

export function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
}
