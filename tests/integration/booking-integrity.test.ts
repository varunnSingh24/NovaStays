/**
 * The database itself must make double-booking impossible. These tests attack
 * the rules with real concurrent transactions on a real Postgres.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { insertBlock, insertBooking, makeUnit, outcome, pool } from "../support/db";

let db: pg.Pool;
beforeAll(() => {
  db = pool(40);
});
afterAll(async () => {
  await db.end();
});

const EXCLUSION = "23P01";

/** Run `fn` on N separate connections, each inside its own transaction, released at the same instant. */
async function simultaneously<T>(n: number, fn: (client: pg.PoolClient, i: number) => Promise<T>) {
  const clients = await Promise.all(Array.from({ length: n }, () => db.connect()));
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  try {
    const runs = clients.map(async (c, i) => {
      await c.query("BEGIN");
      await gate;
      try {
        await fn(c, i);
        await c.query("COMMIT");
        return "ok";
      } catch (e) {
        await c.query("ROLLBACK");
        return (e as { code?: string }).code ?? String(e);
      }
    });
    await new Promise((r) => setTimeout(r, 50)); // let every client reach BEGIN
    release();
    return await Promise.all(runs);
  } finally {
    for (const c of clients) c.release();
  }
}

describe("booking ↔ booking", () => {
  it("rejects an overlapping booking", async () => {
    const u = await makeUnit(db);
    await insertBooking(db, { ...u, checkIn: "2027-01-10", checkOut: "2027-01-13", status: "CONFIRMED" });
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-01-12", checkOut: "2027-01-15" }))).toBe(EXCLUSION);
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-01-08", checkOut: "2027-01-20" }))).toBe(EXCLUSION);
  });

  it("allows back-to-back stays (check-out day is the next check-in)", async () => {
    const u = await makeUnit(db);
    await insertBooking(db, { ...u, checkIn: "2027-02-10", checkOut: "2027-02-13", status: "CONFIRMED" });
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-02-13", checkOut: "2027-02-15" }))).toBe("ok");
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-02-08", checkOut: "2027-02-10" }))).toBe("ok");
  });

  it("treats other units independently", async () => {
    const a = await makeUnit(db);
    const b = await makeUnit(db);
    await insertBooking(db, { ...a, checkIn: "2027-03-01", checkOut: "2027-03-05" });
    expect(await outcome(insertBooking(db, { ...b, checkIn: "2027-03-01", checkOut: "2027-03-05" }))).toBe("ok");
  });

  it.each(["HELD", "CONFIRMED", "CHECKED_IN", "COMPLETED"] as const)("%s keeps its nights", async (status) => {
    const u = await makeUnit(db);
    await insertBooking(db, { ...u, checkIn: "2027-04-01", checkOut: "2027-04-04", status });
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-04-02", checkOut: "2027-04-03" }))).toBe(EXCLUSION);
  });

  it.each(["EXPIRED", "CANCELLED", "REFUNDED"] as const)("%s frees its nights", async (status) => {
    const u = await makeUnit(db);
    await insertBooking(db, { ...u, checkIn: "2027-05-01", checkOut: "2027-05-04", status });
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-05-01", checkOut: "2027-05-04" }))).toBe("ok");
  });

  it("checking a guest in does not free their nights", async () => {
    const u = await makeUnit(db);
    const id = await insertBooking(db, { ...u, checkIn: "2027-06-01", checkOut: "2027-06-05", status: "CONFIRMED" });
    await db.query(`UPDATE "Booking" SET status = 'CHECKED_IN' WHERE id = $1`, [id]);
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-06-03", checkOut: "2027-06-04" }))).toBe(EXCLUSION);
  });

  it("rejects check-out on or before check-in", async () => {
    const u = await makeUnit(db);
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-07-05", checkOut: "2027-07-05" }))).toBe("23514");
    // A reversed range is refused even earlier, by Postgres's own range check.
    expect(["23514", "22000"]).toContain(await outcome(insertBooking(db, { ...u, checkIn: "2027-07-05", checkOut: "2027-07-01" })));
  });

  it("20 guests holding the same dates at the same instant: exactly one wins", async () => {
    const u = await makeUnit(db);
    const results = await simultaneously(20, (c, i) =>
      // Every request overlaps every other one, with slightly different ranges.
      insertBooking(c, { ...u, checkIn: `2027-08-${String(10 + (i % 3)).padStart(2, "0")}`, checkOut: "2027-08-15" }),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === EXCLUSION)).toHaveLength(19);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM "Booking" WHERE "unitId" = $1`, [u.unitId]);
    expect(rows[0].n).toBe(1);
  });
});

describe("booking ↔ owner block", () => {
  it("rejects a booking over a block, and a block over a booking", async () => {
    const u = await makeUnit(db);
    await insertBlock(db, { unitId: u.unitId, startDate: "2027-09-10", endDate: "2027-09-12" });
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-09-11", checkOut: "2027-09-14" }))).toBe(EXCLUSION);

    await insertBooking(db, { ...u, checkIn: "2027-09-20", checkOut: "2027-09-22", status: "CONFIRMED" });
    expect(await outcome(insertBlock(db, { unitId: u.unitId, startDate: "2027-09-21", endDate: "2027-09-25" }))).toBe(EXCLUSION);
  });

  it("allows a block over cancelled bookings and blocks that only touch at the edges", async () => {
    const u = await makeUnit(db);
    await insertBooking(db, { ...u, checkIn: "2027-10-01", checkOut: "2027-10-03", status: "CANCELLED" });
    expect(await outcome(insertBlock(db, { unitId: u.unitId, startDate: "2027-10-01", endDate: "2027-10-03" }))).toBe("ok");
    expect(await outcome(insertBlock(db, { unitId: u.unitId, startDate: "2027-10-03", endDate: "2027-10-04" }))).toBe("ok");
    expect(await outcome(insertBlock(db, { unitId: u.unitId, startDate: "2027-10-02", endDate: "2027-10-05" }))).toBe(EXCLUSION);
  });

  it("re-activating a cancelled booking onto blocked dates is rejected", async () => {
    const u = await makeUnit(db);
    const id = await insertBooking(db, { ...u, checkIn: "2027-10-10", checkOut: "2027-10-12", status: "CANCELLED" });
    await insertBlock(db, { unitId: u.unitId, startDate: "2027-10-10", endDate: "2027-10-11" });
    expect(await outcome(db.query(`UPDATE "Booking" SET status = 'CONFIRMED' WHERE id = $1`, [id]))).toBe(EXCLUSION);
  });

  it("a block and a booking racing for the same nights: exactly one wins, every time", async () => {
    for (let round = 0; round < 15; round++) {
      const u = await makeUnit(db);
      const results = await simultaneously(2, (c, i) =>
        i === 0
          ? insertBooking(c, { ...u, checkIn: "2027-11-10", checkOut: "2027-11-13" })
          : insertBlock(c, { unitId: u.unitId, startDate: "2027-11-11", endDate: "2027-11-14" }),
      );
      expect(results.sort()).toEqual([EXCLUSION, "ok"]);
    }
  });
});

describe("stale holds", () => {
  it("an expired hold still blocks until released, and release_stale_holds frees it in the same transaction", async () => {
    const u = await makeUnit(db);
    await insertBooking(db, {
      ...u,
      checkIn: "2027-12-01",
      checkOut: "2027-12-04",
      status: "HELD",
      holdExpiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    // The constraint can't see the clock: without the sweep this is rejected.
    expect(await outcome(insertBooking(db, { ...u, checkIn: "2027-12-02", checkOut: "2027-12-03" }))).toBe(EXCLUSION);

    const c = await db.connect();
    try {
      await c.query("BEGIN");
      const { rows } = await c.query(`SELECT release_stale_holds($1, '2027-12-02', '2027-12-03') AS n`, [u.unitId]);
      expect(rows[0].n).toBe(1);
      await insertBooking(c, { ...u, checkIn: "2027-12-02", checkOut: "2027-12-03" });
      await c.query("COMMIT");
    } finally {
      c.release();
    }
  });

  it("never releases a hold that is still live", async () => {
    const u = await makeUnit(db);
    await insertBooking(db, {
      ...u,
      checkIn: "2028-01-01",
      checkOut: "2028-01-03",
      holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    const { rows } = await db.query(`SELECT release_stale_holds($1, '2028-01-01', '2028-01-03') AS n`, [u.unitId]);
    expect(rows[0].n).toBe(0);
  });

  it("late payment: re-confirming an expired hold whose dates were taken is rejected (→ auto-refund path)", async () => {
    const u = await makeUnit(db);
    const late = await insertBooking(db, { ...u, checkIn: "2028-02-01", checkOut: "2028-02-03", status: "EXPIRED" });
    await insertBooking(db, { ...u, checkIn: "2028-02-02", checkOut: "2028-02-04", status: "CONFIRMED" });
    expect(await outcome(db.query(`UPDATE "Booking" SET status = 'CONFIRMED' WHERE id = $1`, [late]))).toBe(EXCLUSION);
  });

  it("late payment: re-confirming an expired hold whose dates are still free succeeds", async () => {
    const u = await makeUnit(db);
    const late = await insertBooking(db, { ...u, checkIn: "2028-03-01", checkOut: "2028-03-03", status: "EXPIRED" });
    expect(await outcome(db.query(`UPDATE "Booking" SET status = 'CONFIRMED' WHERE id = $1`, [late]))).toBe("ok");
  });
});

describe("schema guarantees", () => {
  it("the audit log is append-only", async () => {
    await db.query(`INSERT INTO "AuditLog"(id, action, "entityType", "entityId") VALUES ('al_test', 'test', 'X', '1')`);
    expect(await outcome(db.query(`UPDATE "AuditLog" SET action = 'tampered' WHERE id = 'al_test'`))).toBe("P0001");
    expect(await outcome(db.query(`DELETE FROM "AuditLog" WHERE id = 'al_test'`))).toBe("P0001");
  });

  it("every public table has row-level security enabled", async () => {
    const { rows } = await db.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_prisma_migrations' AND NOT c.relrowsecurity`,
    );
    // If this fails, a new migration created a table without `ENABLE ROW LEVEL SECURITY`.
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("the integrity objects exist", async () => {
    const { rows } = await db.query(
      `SELECT conname FROM pg_constraint WHERE conname IN ('booking_no_overlap', 'block_no_overlap') ORDER BY 1`,
    );
    expect(rows.map((r) => r.conname)).toEqual(["block_no_overlap", "booking_no_overlap"]);
    const triggers = await db.query(
      `SELECT tgname FROM pg_trigger WHERE tgname IN ('booking_calendar_guard', 'block_calendar_guard', 'audit_log_no_update') ORDER BY 1`,
    );
    expect(triggers.rows).toHaveLength(3);
  });
});
