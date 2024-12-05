-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "coupon" TEXT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_coupon_fkey" FOREIGN KEY ("coupon") REFERENCES "Coupon"("chargebee_id") ON DELETE SET NULL ON UPDATE CASCADE;
