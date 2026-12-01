import "server-only";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";

const day = (s: string) => new Date(`${s}T00:00:00Z`);

/** Today at a glance, and anything waiting on a person. */
export async function overview() {
  const today = todayIST();
  const week = addDays(today, 7);
  const guestSel = { code: true, checkIn: true, checkOut: true, arrivalTime: true, adults: true, children: true, unit: { select: { name: true } }, guest: { select: { fullName: true, phone: true } } } as const;
  const [arrivals, departures, inHouse, upcoming, formC, failedRefunds, pendingOffline, failedMessages, icalErrors, unpaid, legalDrafts] = await Promise.all([
    db.booking.findMany({ where: { checkIn: day(today), status: { in: ["CONFIRMED", "CHECKED_IN"] } }, select: { ...guestSel, status: true }, orderBy: { arrivalTime: "asc" } }),
    db.booking.findMany({ where: { checkOut: day(today), status: { in: ["CHECKED_IN", "CONFIRMED"] } }, select: { ...guestSel, status: true } }),
    db.booking.count({ where: { status: "CHECKED_IN" } }),
    db.booking.findMany({ where: { checkIn: { gt: day(today), lte: day(week) }, status: "CONFIRMED" }, select: guestSel, orderBy: { checkIn: "asc" } }),
    db.booking.findMany({ where: { formCStatus: "PENDING", status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] }, checkIn: { lte: day(addDays(today, 2)) } }, select: { code: true, checkIn: true, guest: { select: { fullName: true } } } }),
    db.refund.findMany({ where: { status: "FAILED" }, select: { id: true, amountPaise: true, error: true, booking: { select: { code: true } } } }),
    db.refund.findMany({ where: { status: "PENDING", payment: { provider: "OFFLINE" } }, select: { id: true, amountPaise: true, booking: { select: { code: true } } } }),
    db.notification.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 7 * 864e5) } } }),
    db.iCalFeed.findMany({ where: { lastError: { not: null } }, select: { lastError: true, unit: { select: { name: true } } } }),
    db.booking.findMany({ where: { status: { in: ["CONFIRMED", "CHECKED_IN"] }, source: { not: "DIRECT" }, payments: { none: { status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] } } } }, select: { code: true, totalPaise: true, guest: { select: { fullName: true } } } }),
    db.legalPage.count({ where: { reviewedAt: null } }),
  ]);
  return { today, arrivals, departures, inHouse, upcoming, formC, failedRefunds, pendingOffline, failedMessages, icalErrors, unpaid, legalDrafts };
}
