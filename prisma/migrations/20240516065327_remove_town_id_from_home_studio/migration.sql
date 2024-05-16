/*
  Warnings:

  - You are about to drop the column `town_id` on the `HomeStudio` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "HomeStudio" DROP CONSTRAINT "HomeStudio_town_id_fkey";

-- AlterTable
ALTER TABLE "HomeStudio" DROP COLUMN "town_id",
ADD COLUMN     "city" TEXT;
