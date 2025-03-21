-- CreateEnum
CREATE TYPE "PriceType" AS ENUM ('PLAN', 'ADDON');

-- AlterTable
ALTER TABLE "ChargebeeItem" ADD COLUMN     "is_default" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "price_version" INTEGER;

-- CreateTable
CREATE TABLE "SubscriptionItem" (
    "id" TEXT NOT NULL,
    "price_id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "type" "PriceType" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "removed_at" TIMESTAMP(3),

    CONSTRAINT "SubscriptionItem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "SubscriptionItem" ADD CONSTRAINT "SubscriptionItem_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionItem" ADD CONSTRAINT "SubscriptionItem_price_id_fkey" FOREIGN KEY ("price_id") REFERENCES "ChargebeeItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
