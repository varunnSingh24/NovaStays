import "server-only";
import { getSessionUser } from "@/features/auth/guards";
import type { LineItem } from "@/features/pricing/quote";
import type { BookingPolicy } from "@/features/units/public";
import { db } from "@/lib/db";
import { isBookingCode } from "./codes";
import { holdsCookieFor } from "./hold-cookie";

const photoSelect = { id: true, variantVersion: true, widths: true, width: true, height: true, blurDataUrl: true, dominantColor: true, focalX: true, focalY: true, altText: true } as const;

/**
 * A booking as checkout shows it, if this visitor may see it: the browser that
 * made the hold (signed cookie), or the signed-in guest it belongs to. Anyone
 * else gets null, which the page turns into a 404 (so codes can't be probed).
 */
export async function loadCheckout(code: string) {
  if (!isBookingCode(code)) return null;
  const b = await db.booking.findUnique({
    where: { code },
    include: {
      unit: {
        select: {
          id: true, slug: true, name: true, number: true,
          photos: { where: { status: "READY", deletedAt: null }, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], take: 1, select: photoSelect },
        },
      },
      guest: true,
      coupon: { select: { code: true } },
      documents: { where: { purgedAt: null }, select: { id: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      consents: { where: { withdrawnAt: null }, select: { purpose: true, grantedAt: true } },
      formC: { select: { surname: true, givenName: true } },
      payments: { orderBy: { createdAt: "desc" }, select: { status: true, clientVerifiedAt: true, failureReason: true } },
      refunds: { select: { reason: true, status: true, amountPaise: true } },
      invoice: { select: { number: true } },
    },
  });
  if (!b) return null;

  const [user, byCookie, settings] = await Promise.all([
    getSessionUser(),
    holdsCookieFor(code, b.id),
    db.settings.findUnique({ where: { id: 1 }, select: { idRetentionDays: true } }),
  ]);
  const owns = Boolean(user && b.guest.profileId === user.id);
  if (!byCookie && !owns) return null;

  const now = Date.now();
  const live = b.status === "HELD" && Boolean(b.holdExpiresAt && b.holdExpiresAt.getTime() > now);
  return {
    id: b.id,
    code: b.code,
    status: b.status,
    live,
    holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
    unit: { id: b.unit.id, slug: b.unit.slug, name: b.unit.name, number: b.unit.number, cover: b.unit.photos[0] ?? null },
    checkIn: b.checkIn.toISOString().slice(0, 10),
    checkOut: b.checkOut.toISOString().slice(0, 10),
    guests: b.adults + b.children,
    lines: b.lineItems as unknown as LineItem[],
    subtotalPaise: b.subtotalPaise,
    discountPaise: b.discountPaise,
    taxPaise: b.taxPaise,
    totalPaise: b.totalPaise,
    depositPaise: b.depositPaise,
    coupon: b.coupon?.code ?? null,
    policy: b.policySnapshot as unknown as BookingPolicy,
    arrivalTime: b.arrivalTime,
    specialRequests: b.specialRequests,
    formCStatus: b.formCStatus,
    hasFormC: Boolean(b.formC),
    documents: b.documents.map((d) => ({ id: d.id, kind: d.kind, mimeType: d.mimeType, sizeBytes: d.sizeBytes })),
    idConsent: b.consents.some((c) => c.purpose === "ID_PROCESSING"),
    idRetentionDays: settings?.idRetentionDays ?? 30,
    /** The guest record on this booking (anonymous until they sign in at checkout). */
    guest: {
      id: b.guest.id,
      signedIn: owns,
      fullName: b.guest.fullName,
      email: b.guest.email,
      phone: b.guest.phone,
      phoneVerified: Boolean(b.guest.phoneVerifiedAt),
      addressLine: b.guest.addressLine,
      city: b.guest.city,
      state: b.guest.state,
      postalCode: b.guest.postalCode,
      country: b.guest.country,
      nationality: b.guest.nationality,
    },
    /** Paid but not confirmed yet (webhook on its way): the page waits for it. */
    paymentPending:
      (b.status === "HELD" || b.status === "EXPIRED") &&
      !b.refunds.length &&
      b.payments.some((p) => p.status === "AUTHORIZED" || (p.clientVerifiedAt && p.status !== "FAILED")),
    lateRefund: b.refunds.find((r) => r.reason === "LATE_PAYMENT_CONFLICT") ?? null,
    invoiceNumber: b.invoice?.number ?? null,
    /** Who is signed in right now (may not own this booking yet: it's claimed when they save their details). */
    session: user ? { id: user.id, email: user.email, phone: user.phone } : null,
  };
}

export type Checkout = NonNullable<Awaited<ReturnType<typeof loadCheckout>>>;
