/*
  Warnings:

  - A unique constraint covering the columns `[country_code]` on the table `Country` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `country_code` to the `Country` table without a default value. This is not possible if the table is not empty.

*/
-- Step 1: Add the column as nullable first
ALTER TABLE "Country" ADD COLUMN "country_code" TEXT;

-- Step 2: Update existing Australia record
UPDATE "Country" SET "country_code" = 'AU' WHERE "name" = 'Australia';

-- Step 3: Make the column NOT NULL
ALTER TABLE "Country" ALTER COLUMN "country_code" SET NOT NULL;

-- Step 4: Create the unique index
CREATE UNIQUE INDEX "Country_country_code_key" ON "Country"("country_code");
