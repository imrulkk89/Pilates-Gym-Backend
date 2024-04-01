/*
  Warnings:

  - You are about to drop the column `period_unit` on the `Subscription` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "period_unit",
ADD COLUMN     "billing_period" TEXT;
