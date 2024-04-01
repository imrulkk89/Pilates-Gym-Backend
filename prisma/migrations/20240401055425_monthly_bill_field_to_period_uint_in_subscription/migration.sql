/*
  Warnings:

  - You are about to drop the column `monthly_bill` on the `Subscription` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "monthly_bill",
ADD COLUMN     "period_unit" TEXT;
