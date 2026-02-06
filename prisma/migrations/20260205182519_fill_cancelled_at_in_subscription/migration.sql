-- This migration will fill the cancelled_at field in the Subscription table
UPDATE "Subscription"
SET "cancelled_at" = "updated_at"
WHERE status = 'canceled'
  AND "cancelled_at" IS NULL;