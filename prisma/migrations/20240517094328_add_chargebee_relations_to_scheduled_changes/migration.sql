-- AddForeignKey
ALTER TABLE "ScheduledSubscriptionChange" ADD CONSTRAINT "ScheduledSubscriptionChange_new_item_fkey" FOREIGN KEY ("new_item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledSubscriptionChange" ADD CONSTRAINT "ScheduledSubscriptionChange_new_price_id_fkey" FOREIGN KEY ("new_price_id") REFERENCES "ChargebeeItem"("price_id") ON DELETE SET NULL ON UPDATE CASCADE;
