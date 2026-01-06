/*
  Warnings:

  - You are about to alter the column `tax_rate` on the `Subscription` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Decimal(5,2)`.

*/
-- AlterTable
ALTER TABLE "Subscription" ALTER COLUMN "tax_rate" SET DATA TYPE DECIMAL(5,2);
