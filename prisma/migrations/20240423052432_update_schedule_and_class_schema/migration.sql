/*
  Warnings:

  - You are about to drop the column `date` on the `ClassOffer` table. All the data in the column will be lost.
  - Added the required column `week_day` to the `ClassOffer` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "WeekDay" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- AlterTable
ALTER TABLE "ClassOffer" DROP COLUMN "date",
ADD COLUMN     "week_day" "WeekDay" NOT NULL;

-- AlterTable
ALTER TABLE "Schedule" ALTER COLUMN "end_date" DROP NOT NULL;
