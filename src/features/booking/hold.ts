import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { quote } from "@/features/pricing/quote";
import { loadRates, loadTaxSlabs, unavailableNights } from "@/features/pricing/server";
import { bookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";
import { addDays, nightsBetween, parseStay, type ISODate } from "@/lib/dates";
import { bookingCode } from "./codes";

export const HOLD_MINUTES = 15;

export type HoldResult =
  | { ok: true; id: string; code: string; holdExpiresAt: Date }
  | { ok: false; reason: "TAKEN"; message: string; next: { from: ISODate; to: ISODate } | null }
  | { ok: false; reason: string; message: string };

/** Postgres 23P01: the exclusion constraint (or the calendar guard) refused overlapping nights. */
export function isOverlap(e: unknown) {
  const text = `${(e as { code?: string })?.code ?? ""} ${(e as { message?: string })?.message ?? ""} ${JSON.stringify((e as { meta?: unknown })?.meta ?? "")}`;
  return /23P01|booking_no_overlap|exclusion constraint|is blocked for these dates/.test(text);
}

/** The first stay of the same length, from `from` on, that has no taken night (looks 6 months ahead). */
export async function nextFreeStay(unitId: string, from: ISODate, nights: number) {
  const horizon = addDays(from, 183);
  const taken = await unavailableNights(unitId, from, horizon);
  let start = addDays(from, 1);
  while (start < addDays(horizon, -nights)) {
    const end = addDays(start, nights);
    const clash = taken.find((r) => r.from < end && r.to > start);
    if (!clash) return { from: start, to: end };
    start = clash.to; // jump past the clash
  }
  return null;
}

/**
 * Reserve: hold the dates for 15 minutes at the server's price.
 *
 * One transaction: release this unit's expired holds on these nights, then
 * insert a HELD booking. Overlaps are refused by the database itself (exclusion
 * constraint + calendar guard), so two guests clicking Reserve at the same
 * instant can't both get the dates, whatever the application does.
 */
export async function createHold(input: { slug: string; from: ISODate; to: ISODate; guests: number; profileId: string | null; email?: string | null; phone?: string | null }): Promise<HoldResult> {
  const stay = parseStay(input.from, input.to);
  if (!stay) return { ok: false, reason: "INVALID_DATES", message: "Choose a check-in from today and a later check-out." };
  const unit = await db.unit.findFirst({ where: { slug: input.slug, deletedAt: null, status: { in: ["PUBLISHED", "HIDDEN"] } }, select: { id: true } });
  if (!unit) return { ok: false, reason: "NOT_FOUND", message: "This residence isn't taking bookings." };

  const [rates, taxes, policy] = await Promise.all([loadRates(unit.id), loadTaxSlabs(), bookingPolicy(unit.id)]);
  if (!rates) return { ok: false, reason: "NO_RATE", message: "These dates aren't priced yet. Please contact us." };
  const q = quote({ from: stay.from, to: stay.to, guests: input.guests, rates, taxes });
  if (!q.ok) return { ok: false, reason: q.reason, message: q.message };

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = bookingCode();
    try {
      const booking = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT release_stale_holds(${unit.id}, ${stay.from}::date, ${stay.to}::date)`;
        const guest = input.profileId
          ? ((await tx.guest.findUnique({ where: { profileId: input.profileId }, select: { id: true } })) ??
            (await tx.guest.create({ data: { profileId: input.profileId, fullName: "", email: input.email ?? null, phone: input.phone ?? null }, select: { id: true } })))
          : await tx.guest.create({ data: { fullName: "" }, select: { id: true } }); // anonymous until they sign in at checkout
        return tx.booking.create({
          data: {
            code,
            unitId: unit.id,
            guestId: guest.id,
            status: "HELD",
            source: "DIRECT",
            checkIn: new Date(`${stay.from}T00:00:00Z`),
            checkOut: new Date(`${stay.to}T00:00:00Z`),
            adults: input.guests,
            holdExpiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000),
            lineItems: q.lines as unknown as Prisma.InputJsonValue,
            subtotalPaise: q.accommodationPaise + q.feesPaise,
            discountPaise: q.discountPaise,
            taxPaise: q.taxPaise,
            totalPaise: q.totalPaise,
            depositPaise: q.depositPaise,
            policySnapshot: policy as unknown as Prisma.InputJsonValue,
          },
          select: { id: true, code: true, holdExpiresAt: true },
        });
      });
      return { ok: true, id: booking.id, code: booking.code, holdExpiresAt: booking.holdExpiresAt! };
    } catch (e) {
      if (isOverlap(e)) {
        return {
          ok: false,
          reason: "TAKEN",
          message: "These dates were just taken. Here are the next free dates of the same length.",
          next: await nextFreeStay(unit.id, stay.from, nightsBetween(stay.from, stay.to)),
        };
      }
      // A booking-code collision (1 in ~900 million): try another code.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("Couldn't allocate a booking code");
}
