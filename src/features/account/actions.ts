"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/features/auth/guards";
import { cancelBooking } from "@/features/booking/cancel";
import { isBookingCode } from "@/features/booking/codes";
import { runBookingJobs } from "@/features/jobs/booking-jobs";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { reportError } from "@/features/monitoring/report";

export type CancelState = { ok: boolean; message: string } | null;

/** Guest cancels their own confirmed booking, under its frozen policy. */
export async function cancelMyBooking(_prev: CancelState, form: FormData): Promise<CancelState> {
  const code = String(form.get("code") ?? "");
  const user = await getSessionUser();
  if (!user || !isBookingCode(code)) return { ok: false, message: "Sign in again to cancel." };
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm you want to cancel." };
  if (!(await rateLimit(`cancel:${user.id}`, 10, 3600)).allowed) return { ok: false, message: "Too many attempts. Try again later." };
  const b = await db.booking.findFirst({ where: { code, guest: { profileId: user.id } }, select: { id: true } });
  if (!b) return { ok: false, message: "We couldn't find that booking on your account." };

  const r = await cancelBooking(b.id, { profileId: user.id, reason: "Cancelled by the guest online" });
  if (!r.ok) return { ok: false, message: r.message };
  after(() => runBookingJobs(30_000).catch((e) => reportError(e, "jobs")));
  revalidatePath(`/account/bookings/${code}`);
  revalidatePath("/account");
  return { ok: true, message: "Cancelled." };
}
