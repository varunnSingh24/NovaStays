-- Phase 8: editable legal pages.
CREATE TABLE "LegalPage" (
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LegalPage_pkey" PRIMARY KEY ("slug")
);
ALTER TABLE "LegalPage" ENABLE ROW LEVEL SECURITY;
