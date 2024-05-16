/*
  Warnings:

  - You are about to drop the column `timezone` on the `Schedule` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "Schedule" DROP COLUMN "timezone";
