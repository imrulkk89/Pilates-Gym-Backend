/*
  Warnings:

  - You are about to drop the column `cover_image` on the `HomeStudio` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "HomeStudio" DROP COLUMN "cover_image",
ADD COLUMN     "images" TEXT[];
