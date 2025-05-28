-- Step 1: Add a new field for the new reference
ALTER TABLE "ScheduledSubscriptionChange" ADD COLUMN "new_price_id_v2" TEXT;

-- Step 2: Migrate old data to the new field
UPDATE "ScheduledSubscriptionChange" SET "new_price_id_v2" = (
  SELECT "id" FROM "ChargebeeItem" WHERE "price_id" = "ScheduledSubscriptionChange"."new_price_id"
);

-- Step 3: Drop the old foreign key constraint
ALTER TABLE "ScheduledSubscriptionChange" DROP CONSTRAINT "ScheduledSubscriptionChange_new_price_id_fkey";

-- Step 4: Drop the old column
ALTER TABLE "ScheduledSubscriptionChange" DROP COLUMN "new_price_id";

-- Step 5: Rename the new field to the old field name
ALTER TABLE "ScheduledSubscriptionChange" RENAME COLUMN "new_price_id_v2" TO "new_price_id";

-- Step 6: Add the new foreign key constraint
ALTER TABLE "ScheduledSubscriptionChange" ADD CONSTRAINT "ScheduledSubscriptionChange_new_price_id_fkey" FOREIGN KEY ("new_price_id") REFERENCES "ChargebeeItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Drop the old unique index
DROP INDEX "ChargebeeItem_price_id_key";
