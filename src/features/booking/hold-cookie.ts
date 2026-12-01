import "server-only";
import { cookies } from "next/headers";
import { sign, unsign } from "@/lib/crypto";
import { env } from "@/lib/env";

/**
 * A hold belongs to the browser that made it (until the guest signs in, when
 * it's attached to their account). The proof is a signed, httpOnly cookie per
 * booking: uns_hold_<code> = sign(bookingId).
 */
const name = (code: string) => `uns_hold_${code}`;

export async function rememberHold(code: string, bookingId: string) {
  (await cookies()).set(name(code), sign(bookingId, env("booking").BOOKING_SESSION_SECRET), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 2,
  });
}

/** True if this browser made the hold for `bookingId`. */
export async function holdsCookieFor(code: string, bookingId: string) {
  const v = unsign((await cookies()).get(name(code))?.value, env("booking").BOOKING_SESSION_SECRET);
  return v === bookingId;
}
