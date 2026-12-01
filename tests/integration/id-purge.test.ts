/**
 * ID documents are deleted when their time is up (DPDP): after check-out +
 * retention days, or a day after a hold lapses without becoming a booking.
 * The file goes, the row stays as proof of deletion.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import type pg from "pg";
import { purgeGuestDocuments } from "@/features/booking/purge-ids";
import { db } from "@/lib/db";
import { __setStorage } from "@/lib/storage";
import { MemoryStorage } from "@/lib/storage/memory";
import { insertBooking, makeUnit, pool } from "../support/db";

const storage = new MemoryStorage();
let raw: pg.Pool;
beforeAll(() => {
  __setStorage(storage);
  raw = pool(2);
});
afterAll(async () => {
  __setStorage(undefined);
  await raw.end();
  await db.$disconnect();
});

async function doc(bookingId: string, guestId: string, deleteAfter: Date) {
  const key = `${bookingId}/aadhaar_masked-${Math.random().toString(36).slice(2)}.jpg`;
  await storage.put("guest-docs", key, Buffer.from([0xff, 0xd8, 0xff]), { contentType: "image/jpeg" });
  return db.guestDocument.create({ data: { bookingId, guestId, kind: "AADHAAR_MASKED", storageKey: key, mimeType: "image/jpeg", sizeBytes: 3, sha256: "x".repeat(64), deleteAfter } });
}

it("deletes files past retention or from lapsed holds, keeps the rest, and records each deletion", async () => {
  const now = new Date();
  const u = await makeUnit(raw);
  const stay = await insertBooking(raw, { ...u, checkIn: "2027-05-01", checkOut: "2027-05-03", status: "CONFIRMED" });
  const lapsed = await insertBooking(raw, { ...u, checkIn: "2027-06-01", checkOut: "2027-06-03", status: "EXPIRED" });
  const freshLapse = await insertBooking(raw, { ...u, checkIn: "2027-07-01", checkOut: "2027-07-03", status: "EXPIRED" });
  await raw.query(`UPDATE "Booking" SET "updatedAt" = now() - interval '2 days' WHERE id = $1`, [lapsed]);

  const past = await doc(stay, u.guestId, new Date(now.getTime() - 60_000)); // retention over
  const keep = await doc(stay, u.guestId, new Date(now.getTime() + 30 * 864e5)); // still needed
  const abandoned = await doc(lapsed, u.guestId, new Date(now.getTime() + 60 * 864e5)); // hold lapsed 2 days ago
  const recent = await doc(freshLapse, u.guestId, new Date(now.getTime() + 60 * 864e5)); // lapsed just now: give it a day

  const r = await purgeGuestDocuments(now);
  expect(r.purgedDocuments).toBeGreaterThanOrEqual(2);
  const state = async (d: { id: string; storageKey: string }) => ({
    file: Boolean(await storage.stat("guest-docs", d.storageKey)),
    purged: Boolean((await db.guestDocument.findUniqueOrThrow({ where: { id: d.id } })).purgedAt),
  });
  expect(await state(past)).toEqual({ file: false, purged: true });
  expect(await state(abandoned)).toEqual({ file: false, purged: true });
  expect(await state(keep)).toEqual({ file: true, purged: false });
  expect(await state(recent)).toEqual({ file: true, purged: false });
  // Running again finds nothing new for these.
  await purgeGuestDocuments(now);
  expect(await state(keep)).toEqual({ file: true, purged: false });
});
