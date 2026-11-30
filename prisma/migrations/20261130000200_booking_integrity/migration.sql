-- ─────────────────────────────────────────────────────────────────────────────
-- Booking integrity. Hand-written: Prisma can't express any of this.
-- tests/integration/booking-integrity.test.ts proves each rule against a real
-- database, including under concurrent writes.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Booking"     ADD CONSTRAINT booking_dates_valid CHECK ("checkOut" > "checkIn");
ALTER TABLE "BlockedDate" ADD CONSTRAINT block_dates_valid   CHECK ("endDate"  > "startDate");
ALTER TABLE "Booking"     ADD CONSTRAINT booking_guests_valid CHECK (adults >= 1 AND children >= 0);
ALTER TABLE "Booking"     ADD CONSTRAINT booking_money_valid  CHECK ("totalPaise" >= 0 AND "subtotalPaise" >= 0 AND "taxPaise" >= 0 AND "discountPaise" >= 0);

-- 1. No two live bookings for the same unit may overlap, under any race.
--    CHECKED_IN and COMPLETED are included: if they weren't, checking a guest
--    in would free their nights for someone else.
ALTER TABLE "Booking" ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist ("unitId" WITH =, stay WITH &&)
  WHERE (status IN ('HELD', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'));

ALTER TABLE "BlockedDate" ADD CONSTRAINT block_no_overlap
  EXCLUDE USING gist ("unitId" WITH =, stay WITH &&);

-- 2. Bookings vs owner blocks live in two tables, and an exclusion constraint
--    can't span tables. Every write to either table takes the same per-unit
--    transaction lock, then checks the other table, so the two are serialised.
CREATE OR REPLACE FUNCTION unit_calendar_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('unit-calendar:' || NEW."unitId", 0));

  IF TG_TABLE_NAME = 'Booking' THEN
    IF NEW.status IN ('HELD', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND EXISTS (
      SELECT 1 FROM "BlockedDate" b
      WHERE b."unitId" = NEW."unitId"
        AND b.stay && daterange(NEW."checkIn", NEW."checkOut", '[)')
    ) THEN
      RAISE EXCEPTION 'unit % is blocked for these dates', NEW."unitId"
        USING ERRCODE = '23P01'; -- same code as an exclusion violation
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM "Booking" k
      WHERE k."unitId" = NEW."unitId"
        AND k.status IN ('HELD', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED')
        AND k.stay && daterange(NEW."startDate", NEW."endDate", '[)')
    ) THEN
      RAISE EXCEPTION 'unit % has a booking in this range', NEW."unitId"
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER booking_calendar_guard
  BEFORE INSERT OR UPDATE OF "checkIn", "checkOut", status, "unitId" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION unit_calendar_guard();

CREATE TRIGGER block_calendar_guard
  BEFORE INSERT OR UPDATE OF "startDate", "endDate", "unitId" ON "BlockedDate"
  FOR EACH ROW EXECUTE FUNCTION unit_calendar_guard();

-- 3. Stale holds: the constraint's WHERE clause can't reference now(), so an
--    expired-but-unswept hold still blocks its dates. The hold service (Phase 5)
--    calls this in the SAME transaction, just before inserting a new hold, so
--    the every-minute cron is housekeeping, not something correctness depends on.
CREATE OR REPLACE FUNCTION release_stale_holds(p_unit text, p_check_in date, p_check_out date)
RETURNS integer LANGUAGE sql AS $$
  WITH expired AS (
    UPDATE "Booking" SET status = 'EXPIRED', "updatedAt" = now()
    WHERE "unitId" = p_unit
      AND status = 'HELD'
      AND "holdExpiresAt" < now()
      AND stay && daterange(p_check_in, p_check_out, '[)')
    RETURNING 1
  )
  SELECT count(*)::int FROM expired;
$$;

-- 4. The audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END $$;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

-- 5. Row-level security, deny-all. The app connects through Prisma as the table
--    owner, which bypasses RLS. RLS is the second wall in case the public
--    Supabase key is ever pointed at these tables. A CI test fails if any
--    public table is created later without RLS.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables
           WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
