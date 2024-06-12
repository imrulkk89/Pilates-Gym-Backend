/*
  Warnings:

  - You are about to drop the column `special_credits` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "User" DROP COLUMN "special_credits",
ADD COLUMN     "non_expiring_credits" INTEGER NOT NULL DEFAULT 0;
