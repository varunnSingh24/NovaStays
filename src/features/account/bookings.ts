import "server-only";
import type { BookingStatus } from "@/generated/prisma/enums";
import { previewCancellation } from "@/features/booking/cancel";
import type { LineItem } from "@/features/pricing/quote";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";

const photoSelect = { id: true, variantVersion: true, widths: true, width: true, height: true, blurDataUrl: true, dominantColor: true, focalX: true, focalY: true, altText: true } as const;
const SHOWN: BookingStatus[] = ["CONFIRMED", "CHECKED_IN", "COMPLETED", "CANCELLED", "REFUNDED"];
const ENDED: BookingStatus[] = ["CANCELLED", "REFUNDED", "EXPIRED"];
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The signed-in guest's bookings: paid ones (any state since), a hold still running, a late payment being refunded. */
export async function myBookings(profileId: string) {
  const rows = await db.booking.findMany({
    where: {
      guest: { profileId },
      // Paid bookings in any state since; a hold still running; and a hold that ended but was paid late (its refund is tracked here).
      OR: [{ status: { in: SHOWN } }, { status: "HELD", holdExpiresAt: { gt: new Date() } }, { status: "EXPIRED", refunds: { some: {} } }],
    },
    orderBy: { checkIn: "desc" },
    take: 100,
    select: {
      code: true, status: true, checkIn: true, checkOut: true, adults: true, children: true, totalPaise: true,
      unit: { select: { name: true, slug: true, photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: photoSelect } } },
    },
  });
  const today = iso(new Date());
  const view = rows.map((b) => ({
    code: b.code,
    status: b.status,
    checkIn: iso(b.checkIn),
    checkOut: iso(b.checkOut),
    guests: b.adults + b.children,
    totalPaise: b.totalPaise,
    unit: { name: b.unit.name, slug: b.unit.slug, cover: b.unit.photos[0] ?? null },
  }));
  return {
    upcoming: view.filter((b) => b.checkOut >= today && !ENDED.includes(b.status)).reverse(),
    past: view.filter((b) => b.checkOut < today || ENDED.includes(b.status)),
  };
}
export type MyBooking = Awaited<ReturnType<typeof myBookings>>["upcoming"][number];

/** One booking, only if it belongs to this guest. */
export async function myBooking(profileId: string, code: string) {
  const b = await db.booking.findFirst({
    where: { code, guest: { profileId } },
    include: {
      unit: { select: { name: true, slug: true, addressLine: true, placeholderFields: true, photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: photoSelect } } },
      guest: { select: { fullName: true, email: true, phone: true } },
      invoice: { select: { number: true, issuedAt: true } },
      payments: { where: { status: { in: ["CAPTURED", "REFUNDED", "PARTIALLY_REFUNDED"] } }, orderBy: { capturedAt: "asc" }, select: { razorpayPaymentId: true, amountPaise: true, method: true, capturedAt: true, status: true } },
      refunds: { orderBy: { createdAt: "asc" }, select: { id: true, amountPaise: true, reason: true, status: true, createdAt: true, processedAt: true } },
    },
  });
  if (!b) return null;
  const cancel = b.status === "CONFIRMED" ? await db.$transaction((tx) => previewCancellation(tx, b.id)) : null;
  return {
    id: b.id,
    code: b.code,
    status: b.status,
    checkIn: iso(b.checkIn),
    checkOut: iso(b.checkOut),
    guests: b.adults + b.children,
    unit: { name: b.unit.name, slug: b.unit.slug, address: b.unit.addressLine && !b.unit.placeholderFields.includes("location") ? b.unit.addressLine : null, cover: b.unit.photos[0] ?? null },
    guest: b.guest,
    lines: b.lineItems as unknown as LineItem[],
    totalPaise: b.totalPaise,
    policy: b.policySnapshot as unknown as BookingPolicy,
    arrivalTime: b.arrivalTime,
    invoice: b.invoice,
    payments: b.payments,
    refunds: b.refunds,
    cancelledAt: b.cancelledAt,
    cancel,
  };
}
export type MyBookingDetail = NonNullable<Awaited<ReturnType<typeof myBooking>>>;
