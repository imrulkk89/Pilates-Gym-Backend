/*
  Warnings:

  - You are about to drop the column `air_condition` on the `StudioFacilities` table. All the data in the column will be lost.
  - You are about to drop the column `parking` on the `StudioFacilities` table. All the data in the column will be lost.
  - You are about to drop the column `toilets` on the `StudioFacilities` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "StudioFacilities" DROP COLUMN "air_condition",
DROP COLUMN "parking",
DROP COLUMN "toilets",
ADD COLUMN     "air_conditioning" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "parking_details" TEXT,
ADD COLUMN     "toilets_details" TEXT;
