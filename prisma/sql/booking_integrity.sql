-- ─────────────────────────────────────────────────────────────────────────────
-- Booking integrity. Applied as a hand-written Prisma migration in Phase 1
-- (prisma migrate dev --create-only, then paste). Prisma can't express any of it.
-- A CI test asserts these objects exist after `prisma migrate deploy`.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Stay ranges, derived from the dates so they can never disagree with them.
ALTER TABLE "Booking"
  DROP COLUMN IF EXISTS stay,
  ADD COLUMN stay daterange
    GENERATED ALWAYS AS (daterange("checkIn", "checkOut", '[)')) STORED;

ALTER TABLE "BlockedDate"
  DROP COLUMN IF EXISTS stay,
  ADD COLUMN stay daterange
    GENERATED ALWAYS AS (daterange("startDate", "endDate", '[)')) STORED;

ALTER TABLE "Booking"     ADD CONSTRAINT booking_dates_valid CHECK ("checkOut" > "checkIn");
ALTER TABLE "BlockedDate" ADD CONSTRAINT block_dates_valid   CHECK ("endDate"  > "startDate");

-- 2. No two live bookings for the same unit may overlap. Enforced by Postgres,
--    so it holds under any race. Note CHECKED_IN and COMPLETED are included:
--    if only HELD/CONFIRMED were listed, checking a guest in would free their
--    nights for someone else.
ALTER TABLE "Booking" ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist ("unitId" WITH =, stay WITH &&)
  WHERE (status IN ('HELD', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'));

ALTER TABLE "BlockedDate" ADD CONSTRAINT block_no_overlap
  EXCLUDE USING gist ("unitId" WITH =, stay WITH &&);

-- 3. Bookings vs owner blocks live in two tables, and an exclusion constraint
--    can't span tables. Every write to either table takes the same per-unit
--    transaction lock first, then checks the other table, so the two writes
--    are serialised and the check can't race.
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

-- 4. Stale holds. The constraint's WHERE clause can't reference now(), so a hold
--    that has expired but hasn't been swept yet still blocks its dates. The hold
--    service therefore runs this in the SAME transaction, just before inserting
--    a new hold. That makes the every-minute cron housekeeping, not something
--    correctness depends on.
--
--   UPDATE "Booking" SET status = 'EXPIRED', "updatedAt" = now()
--   WHERE "unitId" = $1 AND status = 'HELD' AND "holdExpiresAt" < now()
--     AND stay && daterange($2, $3, '[)');

-- 5. The audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END $$;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

-- 6. Row-level security. The app talks to Postgres through Prisma as a
--    privileged role. RLS is a second wall in case the anon/public Supabase
--    key is ever used against these tables directly: no policies = deny all.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
