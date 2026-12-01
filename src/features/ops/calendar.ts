import "server-only";
import { addDays, addMonths, daysInMonth, startOfMonth, todayIST, type ISODate } from "@/lib/dates";
import { db } from "@/lib/db";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** One month for every residence: bookings (live holds included) and blocks, clipped to the month. */
export async function monthCalendar(month: string) {
  const first = /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : startOfMonth(todayIST());
  const days = daysInMonth(first);
  const end = addDays(first, days);
  const start = new Date(`${first}T00:00:00Z`);
  const stop = new Date(`${end}T00:00:00Z`);
  const now = new Date();
  const [units, bookings, blocks, feeds] = await Promise.all([
    db.unit.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { id: true, name: true, number: true, status: true } }),
    db.booking.findMany({
      where: {
        checkIn: { lt: stop },
        checkOut: { gt: start },
        OR: [{ status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } }, { status: "HELD", holdExpiresAt: { gt: now } }],
      },
      select: { code: true, unitId: true, status: true, checkIn: true, checkOut: true, source: true, guest: { select: { fullName: true } } },
    }),
    db.blockedDate.findMany({ where: { startDate: { lt: stop }, endDate: { gt: start } }, select: { id: true, unitId: true, startDate: true, endDate: true, reason: true, note: true } }),
    db.iCalFeed.findMany({ select: { unitId: true, exportToken: true, importUrl: true, importLabel: true, lastSyncedAt: true, lastError: true, lastImported: true } }),
  ]);
  const col = (d: ISODate) => Math.max(0, Math.min(days, Math.round((Date.parse(`${d}T00:00:00Z`) - start.getTime()) / 864e5)));
  return {
    month: first.slice(0, 7),
    prev: addMonths(first, -1).slice(0, 7),
    next: addMonths(first, 1).slice(0, 7),
    first,
    days,
    today: todayIST(),
    units: units.map((u) => ({
      ...u,
      feed: feeds.find((f) => f.unitId === u.id) ?? null,
      bookings: bookings
        .filter((b) => b.unitId === u.id)
        .map((b) => ({ code: b.code, status: b.status, source: b.source, guest: b.guest.fullName || "Guest", checkIn: iso(b.checkIn), checkOut: iso(b.checkOut), from: col(iso(b.checkIn)), to: col(iso(b.checkOut)) })),
      blocks: blocks
        .filter((b) => b.unitId === u.id)
        .map((b) => ({ id: b.id, reason: b.reason, note: b.note, start: iso(b.startDate), end: iso(b.endDate), from: col(iso(b.startDate)), to: col(iso(b.endDate)) })),
    })),
  };
}
export type MonthCalendar = Awaited<ReturnType<typeof monthCalendar>>;
