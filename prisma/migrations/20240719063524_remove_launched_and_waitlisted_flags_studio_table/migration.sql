/*
  Warnings:

  - You are about to drop the column `isLaunched` on the `HomeStudio` table. All the data in the column will be lost.
  - You are about to drop the column `isWaitlisted` on the `HomeStudio` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "HomeStudio" DROP COLUMN "isLaunched",
DROP COLUMN "isWaitlisted";
