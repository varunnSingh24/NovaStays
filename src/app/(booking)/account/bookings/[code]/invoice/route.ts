import { getSessionUser } from "@/features/auth/guards";
import { isBookingCode } from "@/features/booking/codes";
import { invoicePdf } from "@/features/invoices/file";
import { db } from "@/lib/db";

/**
 * GET /account/bookings/<code>/invoice — the GST invoice PDF, for the guest
 * the booking belongs to (or an admin). Anyone else gets 404, so codes can't
 * be probed. Never cached by browsers or CDNs.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await getSessionUser();
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!user || !isBookingCode(code)) return notFound();
  const [b, profile] = await Promise.all([
    db.booking.findUnique({ where: { code }, select: { id: true, guest: { select: { profileId: true } } } }),
    db.profile.findUnique({ where: { id: user.id }, select: { role: true } }),
  ]);
  const admin = profile?.role === "MANAGER" || (profile?.role === "OWNER" && user.aal === "aal2");
  if (!b || (b.guest.profileId !== user.id && !admin)) return notFound();
  const file = await invoicePdf(b.id);
  if (!file) return notFound();
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
