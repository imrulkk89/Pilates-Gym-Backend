-- Step 1: Ensure Australia exists
WITH aus AS (
  SELECT id FROM "Country" WHERE name = 'Australia' LIMIT 1
)
INSERT INTO "Country"(id, name, currency, created_at, updated_at)
SELECT gen_random_uuid(), 'Australia', 'AUD', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM aus);

-- Step 2: Add the column as nullable first
ALTER TABLE "PlanSet" ADD COLUMN "country_id" TEXT;

-- Step 3: Update all existing plan sets
UPDATE "PlanSet" 
SET "country_id" = (SELECT id FROM "Country" WHERE name = 'Australia' LIMIT 1)
WHERE "country_id" IS NULL;

-- Step 4: Make the column NOT NULL
ALTER TABLE "PlanSet" ALTER COLUMN "country_id" SET NOT NULL;

-- Step 5: Add the foreign key constraint
ALTER TABLE "PlanSet" ADD CONSTRAINT "PlanSet_country_id_fkey" 
FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
