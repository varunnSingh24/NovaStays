import pg from "pg";

export const TEST_URL = process.env.TEST_DATABASE_URL ?? "";

export function pool(max = 30) {
  return new pg.Pool({ connectionString: TEST_URL, max });
}

let n = 0;
const id = (prefix: string) => `${prefix}_${process.pid}_${Date.now().toString(36)}_${n++}`;

export async function makeUnit(db: pg.Pool | pg.PoolClient) {
  const unitId = id("unit");
  await db.query(
    `INSERT INTO "Unit"(id, slug, number, name, type, "maxGuests", beds, bathrooms, "updatedAt")
     VALUES ($1, $1, 1, 'Test unit', 'ONE_BHK', 2, 1, 1, now())`,
    [unitId],
  );
  const guestId = id("guest");
  await db.query(`INSERT INTO "Guest"(id, "fullName", "updatedAt") VALUES ($1, 'Test guest', now())`, [guestId]);
  return { unitId, guestId };
}

export type Status = "HELD" | "CONFIRMED" | "CHECKED_IN" | "COMPLETED" | "EXPIRED" | "CANCELLED" | "REFUNDED";

export async function insertBooking(
  db: pg.Pool | pg.PoolClient,
  b: { unitId: string; guestId: string; checkIn: string; checkOut: string; status?: Status; holdExpiresAt?: string },
) {
  const bookingId = id("bk");
  await db.query(
    `INSERT INTO "Booking"(id, code, "unitId", "guestId", status, "checkIn", "checkOut", adults,
       "lineItems", "subtotalPaise", "taxPaise", "totalPaise", "policySnapshot", "holdExpiresAt", "updatedAt")
     VALUES ($1, $1, $2, $3, $4, $5, $6, 2, '[]', 100000, 5000, 105000, '{}', $7, now())`,
    [bookingId, b.unitId, b.guestId, b.status ?? "HELD", b.checkIn, b.checkOut, b.holdExpiresAt ?? null],
  );
  return bookingId;
}

export async function insertBlock(db: pg.Pool | pg.PoolClient, b: { unitId: string; startDate: string; endDate: string }) {
  const blockId = id("blk");
  await db.query(`INSERT INTO "BlockedDate"(id, "unitId", "startDate", "endDate") VALUES ($1, $2, $3, $4)`, [
    blockId,
    b.unitId,
    b.startDate,
    b.endDate,
  ]);
  return blockId;
}

/** Postgres error code of a rejected promise, or "ok". */
export async function outcome(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}
