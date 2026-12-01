-- Phase 6: payments, refunds, invoices.
ALTER TYPE "RefundReason" ADD VALUE IF NOT EXISTS 'DUPLICATE_PAYMENT';
ALTER TYPE "RefundReason" ADD VALUE IF NOT EXISTS 'AMOUNT_MISMATCH';
ALTER TABLE "Refund" ADD COLUMN IF NOT EXISTS "error" TEXT;

-- Private bucket for invoice PDFs (Supabase only; a no-op on plain Postgres).
-- Read only by the server with the secret key, so no policies.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    RAISE NOTICE 'storage schema not found: skipping invoices bucket';
    RETURN;
  END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('invoices', 'invoices', false, 5242880, ARRAY['application/pdf'])
  ON CONFLICT (id) DO NOTHING;
END
$migration$;
