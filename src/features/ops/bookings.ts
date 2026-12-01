import "server-only";
import type { BookingStatus, Prisma } from "@/generated/prisma/client";
import { previewCancellation } from "@/features/booking/cancel";
import { checkInInstant } from "@/features/payments/refund-policy";
import type { LineItem } from "@/features/pricing/quote";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
export const PAGE_SIZE = 50;

export type BookingFilters = { status?: string; unit?: string; q?: string; from?: string; to?: string; formc?: string; page?: number };

/** Bookings for the admin list. Holds that lapsed unpaid are hidden unless asked for. */
export async function listBookings(f: BookingFilters) {
  const where: Prisma.BookingWhereInput = {};
  if (f.status && f.status !== "ALL") where.status = f.status as BookingStatus;
  else where.NOT = { status: "EXPIRED", payments: { none: {} } };
  if (f.unit) where.unitId = f.unit;
  if (f.formc === "pending") where.formCStatus = "PENDING";
  if (f.from) where.checkOut = { gt: new Date(`${f.from}T00:00:00Z`) };
  if (f.to) where.checkIn = { lt: new Date(`${f.to}T00:00:00Z`) };
  const q = f.q?.trim();
  if (q) {
    where.OR = [
      { code: { contains: q.toUpperCase() } },
      { guest: { fullName: { contains: q, mode: "insensitive" } } },
      { guest: { email: { contains: q.toLowerCase() } } },
      { guest: { phone: { contains: q.replace(/\s/g, "") } } },
    ];
  }
  const page = Math.max(1, f.page ?? 1);
  const [rows, total, units] = await Promise.all([
    db.booking.findMany({
      where,
      orderBy: [{ checkIn: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        code: true, status: true, source: true, checkIn: true, checkOut: true, adults: true, children: true, totalPaise: true, formCStatus: true, createdAt: true,
        unit: { select: { name: true } },
        guest: { select: { fullName: true, phone: true, email: true } },
        payments: { where: { status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] } }, select: { id: true }, take: 1 },
      },
    }),
    db.booking.count({ where }),
    db.unit.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { number: "asc" }], select: { id: true, name: true } }),
  ]);
  return {
    page,
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    units,
    rows: rows.map((b) => ({
      code: b.code,
      status: b.status,
      source: b.source,
      checkIn: iso(b.checkIn)!,
      checkOut: iso(b.checkOut)!,
      guests: b.adults + b.children,
      totalPaise: b.totalPaise,
      paid: b.payments.length > 0,
      formC: b.formCStatus,
      unit: b.unit.name,
      guest: b.guest.fullName || b.guest.email || b.guest.phone || "Not given yet",
      contact: b.guest.phone ?? b.guest.email ?? "",
    })),
  };
}

/** Everything about one booking, for the admin. Passport and visa numbers stay encrypted (revealed by a logged action). */
export async function bookingForAdmin(code: string) {
  const b = await db.booking.findUnique({
    where: { code },
    include: {
      unit: { select: { id: true, name: true, slug: true } },
      guest: true,
      coupon: { select: { code: true } },
      payments: { orderBy: { createdAt: "asc" } },
      refunds: { orderBy: { createdAt: "asc" }, include: { creditNote: { select: { id: true, number: true } } } },
      invoice: { select: { number: true, issuedAt: true } },
      documents: { orderBy: { createdAt: "asc" }, select: { id: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true, deleteAfter: true, purgedAt: true } },
      formC: true,
      consents: { select: { purpose: true, grantedAt: true, noticeVersion: true, withdrawnAt: true } },
      notifications: { orderBy: { createdAt: "asc" }, select: { id: true, template: true, channel: true, recipient: true, status: true, sendAfter: true, sentAt: true, error: true } },
    },
  });
  if (!b) return null;
  const [history, cancel] = await Promise.all([
    db.auditLog.findMany({ where: { entityType: "Booking", entityId: b.id }, orderBy: { createdAt: "asc" }, select: { id: true, action: true, createdAt: true, after: true, actor: { select: { email: true } } } }),
    b.status === "CONFIRMED" || b.status === "CHECKED_IN" ? db.$transaction((tx) => previewCancellation(tx, b.id, new Date(), true)) : Promise.resolve(null),
  ]);
  const paidPaise = b.payments.filter((p) => ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(p.status)).reduce((s, p) => s + p.amountPaise, 0);
  const refundedPaise = b.refunds.filter((r) => r.status !== "FAILED").reduce((s, r) => s + r.amountPaise, 0);
  const depositReturned = b.refunds.some((r) => r.reason === "DEPOSIT_RETURN" && r.status !== "FAILED");
  return {
    ...b,
    checkInISO: iso(b.checkIn)!,
    checkOutISO: iso(b.checkOut)!,
    lines: b.lineItems as unknown as LineItem[],
    policy: b.policySnapshot as unknown as BookingPolicy,
    paidPaise,
    refundedPaise,
    refundablePaise: Math.max(0, paidPaise - refundedPaise),
    depositReturned,
    history,
    cancel,
    // FRRO: within 24 hours of the guest's arrival.
    formCDue: b.formCStatus === "PENDING" ? new Date(checkInInstant(iso(b.checkIn)!, (b.policySnapshot as unknown as BookingPolicy)?.checkInTime ?? "14:00").getTime() + 24 * 3_600_000) : null,
  };
}
export type AdminBooking = NonNullable<Awaited<ReturnType<typeof bookingForAdmin>>>;
