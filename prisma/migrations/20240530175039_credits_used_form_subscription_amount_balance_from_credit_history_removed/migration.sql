/*
  Warnings:

  - You are about to drop the column `amount` on the `CreditHistory` table. All the data in the column will be lost.
  - You are about to drop the column `balance` on the `CreditHistory` table. All the data in the column will be lost.
  - You are about to drop the column `credits_used` on the `Subscription` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "CreditHistory" DROP COLUMN "amount",
DROP COLUMN "balance";

-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "credits_used";
