/*
  Warnings:

  - The `fill_strategy` column on the `BookingSettings` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `wait_list_strategy` column on the `CapacitySettings` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "WaitListStrategy" AS ENUM ('FIRST_PERSON', 'FIRST_OFF_PEAK');

-- CreateEnum
CREATE TYPE "FillStrategy" AS ENUM ('NOTIFY_EVERYONE', 'FILL_AUTOMATICALLY');

-- AlterTable
ALTER TABLE "BookingSettings" DROP COLUMN "fill_strategy",
ADD COLUMN     "fill_strategy" "FillStrategy" NOT NULL DEFAULT 'NOTIFY_EVERYONE';

-- AlterTable
ALTER TABLE "CapacitySettings" DROP COLUMN "wait_list_strategy",
ADD COLUMN     "wait_list_strategy" "WaitListStrategy" NOT NULL DEFAULT 'FIRST_PERSON';

-- DropEnum
DROP TYPE "FillStragety";

-- DropEnum
DROP TYPE "WaitListStragety";
