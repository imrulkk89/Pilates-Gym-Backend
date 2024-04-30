/*
  Warnings:

  - The `fill_strategy` column on the `BookingSettings` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `wait_list_strategy` column on the `CapacitySettings` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `date` on the `ClassOffer` table. All the data in the column will be lost.
  - Added the required column `week_day` to the `ClassOffer` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "FillStrategy" AS ENUM ('NOTIFY_EVERYONE', 'FILL_AUTOMATICALLY');

-- CreateEnum
CREATE TYPE "WaitListStrategy" AS ENUM ('FIRST_PERSON', 'FIRST_OFF_PEAK');

-- CreateEnum
CREATE TYPE "WeekDay" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ClassOfferType" ADD VALUE 'STRETCH';
ALTER TYPE "ClassOfferType" ADD VALUE 'ORIENTATION';

-- AlterTable
ALTER TABLE "BookingSettings" DROP COLUMN "fill_strategy",
ADD COLUMN     "fill_strategy" "FillStrategy" NOT NULL DEFAULT 'NOTIFY_EVERYONE';

-- AlterTable
ALTER TABLE "CapacitySettings" DROP COLUMN "wait_list_strategy",
ADD COLUMN     "wait_list_strategy" "WaitListStrategy" NOT NULL DEFAULT 'FIRST_PERSON';

-- AlterTable
ALTER TABLE "ClassOffer" DROP COLUMN "date",
ADD COLUMN     "week_day" "WeekDay" NOT NULL;

-- AlterTable
ALTER TABLE "Schedule" ALTER COLUMN "end_date" DROP NOT NULL;

-- DropEnum
DROP TYPE "FillStragety";

-- DropEnum
DROP TYPE "WaitListStragety";
