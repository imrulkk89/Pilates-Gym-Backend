-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "sub_total" INTEGER,
ADD COLUMN     "tax_rate" DOUBLE PRECISION,
ADD COLUMN     "total" INTEGER;
