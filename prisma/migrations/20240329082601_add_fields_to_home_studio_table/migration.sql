/*
  Warnings:

  - Added the required column `email` to the `HomeStudio` table without a default value. This is not possible if the table is not empty.
  - Added the required column `phone_number` to the `HomeStudio` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "email" TEXT NOT NULL,
ADD COLUMN     "facebook" TEXT,
ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "phone_number" TEXT NOT NULL,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "website_url" TEXT;
