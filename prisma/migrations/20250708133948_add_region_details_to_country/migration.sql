-- AlterTable
ALTER TABLE "Country" ADD COLUMN     "currency" TEXT,
ADD COLUMN     "date_format" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "require_billing_address" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "time_format" TEXT;

-- Backfill existing row (there should just be 1 for Australia) with AUD
UPDATE "Country" SET "currency" = 'AUD' WHERE "currency" IS NULL;

-- Alter currency column to be required
ALTER TABLE "Country" ALTER COLUMN "currency" SET NOT NULL;
