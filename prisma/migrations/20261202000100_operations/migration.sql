-- Phase 7: operations admin.

-- Blocks synced from other channels' calendars (iCal).
ALTER TYPE "BlockReason" ADD VALUE IF NOT EXISTS 'ICAL';
ALTER TABLE "BlockedDate" ADD COLUMN "externalUid" TEXT;
CREATE UNIQUE INDEX "BlockedDate_unitId_externalUid_key" ON "BlockedDate"("unitId", "externalUid");
ALTER TABLE "ICalFeed" ADD COLUMN "importLabel" TEXT, ADD COLUMN "lastError" TEXT, ADD COLUMN "lastImported" INTEGER;

-- Offline payments for phone and walk-in bookings.
CREATE TYPE "PaymentProvider" AS ENUM ('RAZORPAY', 'OFFLINE');
ALTER TABLE "Payment" ADD COLUMN "provider" "PaymentProvider" NOT NULL DEFAULT 'RAZORPAY',
  ADD COLUMN "reference" TEXT, ADD COLUMN "recordedById" TEXT,
  ALTER COLUMN "razorpayOrderId" DROP NOT NULL;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_razorpay_has_order" CHECK ("provider" = 'OFFLINE' OR "razorpayOrderId" IS NOT NULL);

-- GST credit notes.
CREATE TABLE "CreditNote" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "refundId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "financialYear" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "snapshot" JSONB NOT NULL,
  "pdfKey" TEXT,
  CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CreditNote_refundId_key" ON "CreditNote"("refundId");
CREATE UNIQUE INDEX "CreditNote_number_key" ON "CreditNote"("number");
CREATE UNIQUE INDEX "CreditNote_financialYear_sequence_key" ON "CreditNote"("financialYear", "sequence");
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Every table is closed to the anon/authenticated roles; the server uses its own connection.
ALTER TABLE "CreditNote" ENABLE ROW LEVEL SECURITY;
