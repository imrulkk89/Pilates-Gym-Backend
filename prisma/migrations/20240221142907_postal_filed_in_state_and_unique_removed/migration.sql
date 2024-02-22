/*
  Warnings:

  - Added the required column `postal` to the `State` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "State_name_key";

-- DropIndex
DROP INDEX "Town_name_key";

-- AlterTable
ALTER TABLE "State" ADD COLUMN     "postal" TEXT NOT NULL;
