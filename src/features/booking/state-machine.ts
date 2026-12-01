import "server-only";
import type { BookingStatus, Prisma } from "@/generated/prisma/client";

/**
 * Booking states (docs/PLAN.md §6.1). This module is the only code allowed to
 * change Booking.status. Every change is a conditional UPDATE ("… WHERE status IN
 * (allowed from-states)"), so two concurrent changes can't both win.
 *
 *   HELD ──payment──► CONFIRMED ──► CHECKED_IN ──► COMPLETED
 *    │                   │
 *    └─expires─► EXPIRED └─cancel─► CANCELLED ──► REFUNDED
 *   A late payment can re-confirm an EXPIRED or CANCELLED hold if the dates are still free (Phase 6).
 */
export const TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  HELD: ["CONFIRMED", "EXPIRED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED"],
  CHECKED_IN: ["COMPLETED"],
  COMPLETED: [],
  EXPIRED: ["CONFIRMED"],
  CANCELLED: ["CONFIRMED", "REFUNDED"],
  REFUNDED: [],
};

export const canTransition = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

/** States that `to` may be entered from. */
export const fromStates = (to: BookingStatus) => (Object.keys(TRANSITIONS) as BookingStatus[]).filter((s) => TRANSITIONS[s].includes(to));

export class TransitionError extends Error {
  constructor(public bookingId: string, public to: BookingStatus) {
    super(`Booking ${bookingId} can't move to ${to} from its current state`);
  }
}

/**
 * Move one booking to `to`, but only from a state that allows it (optionally
 * narrowed by `onlyFrom`). Returns the new status or throws TransitionError if
 * the booking was in some other state (someone else got there first).
 */
export async function transition(
  tx: Prisma.TransactionClient,
  bookingId: string,
  to: BookingStatus,
  opts: { onlyFrom?: BookingStatus[]; data?: Omit<Prisma.BookingUpdateManyMutationInput, "status"> } = {},
) {
  const allowed = (opts.onlyFrom ?? fromStates(to)).filter((s) => canTransition(s, to));
  const { count } = await tx.booking.updateMany({ where: { id: bookingId, status: { in: allowed } }, data: { ...opts.data, status: to } });
  if (count !== 1) throw new TransitionError(bookingId, to);
  return to;
}

/** Housekeeping: every unpaid hold past its expiry becomes EXPIRED. Correctness never depends on this (holds are swept in the hold transaction too). */
export async function expireStaleHolds(tx: Prisma.TransactionClient) {
  const { count } = await tx.booking.updateMany({ where: { status: "HELD", holdExpiresAt: { lt: new Date() } }, data: { status: "EXPIRED" } });
  return count;
}
