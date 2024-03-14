/*
  Warnings:

  - You are about to drop the column `regular_credits` on the `Subscription` table. All the data in the column will be lost.
  - You are about to drop the column `special_credits` on the `Subscription` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "regular_credits",
DROP COLUMN "special_credits";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "regular_credits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "special_credits" INTEGER NOT NULL DEFAULT 0;
