-- DropForeignKey
ALTER TABLE "ScheduledSubscriptionChange" DROP CONSTRAINT "ScheduledSubscriptionChange_new_price_id_fkey";

-- DropIndex
DROP INDEX "ChargebeeItem_price_id_key";

-- AddForeignKey
ALTER TABLE "ScheduledSubscriptionChange" ADD CONSTRAINT "ScheduledSubscriptionChange_new_price_id_fkey" FOREIGN KEY ("new_price_id") REFERENCES "ChargebeeItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
