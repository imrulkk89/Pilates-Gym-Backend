/*
  Warnings:

  - You are about to drop the column `date` on the `ClassInstance` table. All the data in the column will be lost.
  - Made the column `end_date` on table `ClassInstance` required. This step will fail if there are existing NULL values in that column.
  - Made the column `start_date` on table `ClassInstance` required. This step will fail if there are existing NULL values in that column.

*/

-- AlterTable
ALTER TABLE "ClassInstance" DROP COLUMN "date",
ALTER COLUMN "end_date" SET NOT NULL,
ALTER COLUMN "start_date" SET NOT NULL;
