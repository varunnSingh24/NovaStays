import { randomInt } from "node:crypto";

/** No 0/O or 1/I/L: easy to read out over the phone. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A guest-facing booking code like UNS-7K2Q9M (31^6 ≈ 887 million). */
export function bookingCode() {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `UNS-${s}`;
}

export const isBookingCode = (s: unknown): s is string => typeof s === "string" && /^UNS-[2-9A-HJKMNP-Z]{6}$/.test(s);
