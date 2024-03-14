/*
  Warnings:

  - You are about to drop the column `green_credits` on the `Subscription` table. All the data in the column will be lost.
  - You are about to drop the column `usual_credits` on the `Subscription` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "green_credits",
DROP COLUMN "usual_credits",
ADD COLUMN     "regular_credits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "special_credits" INTEGER NOT NULL DEFAULT 0;
