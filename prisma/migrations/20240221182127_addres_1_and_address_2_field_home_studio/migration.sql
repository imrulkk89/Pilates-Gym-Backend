/*
  Warnings:

  - You are about to drop the column `address` on the `HomeStudio` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "HomeStudio" DROP COLUMN "address",
ADD COLUMN     "address_1" TEXT,
ADD COLUMN     "address_2" TEXT;
