/*
  Warnings:

  - You are about to drop the column `ideal_time_end` on the `UserClassPreferences` table. All the data in the column will be lost.
  - You are about to drop the column `ideal_time_start` on the `UserClassPreferences` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "UserClassPreferences" DROP COLUMN "ideal_time_end",
DROP COLUMN "ideal_time_start";
