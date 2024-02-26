-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "switch_date" TIMESTAMP(3),
ADD COLUMN     "switch_item" TEXT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_switch_item_fkey" FOREIGN KEY ("switch_item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE SET NULL ON UPDATE CASCADE;
