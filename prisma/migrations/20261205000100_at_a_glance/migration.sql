-- Homepage: "At a glance" band (residences, guests, nightly price, check-in, all from existing data).
-- A new enum value can't be used in the transaction that adds it, so the row is inserted by the next migration.
ALTER TYPE "ChapterKey" ADD VALUE IF NOT EXISTS 'AT_A_GLANCE' AFTER 'MANIFESTO';
