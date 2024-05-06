-- CreateTable
CREATE TABLE "ScheduledSubscriptionChange" (
    "id" TEXT NOT NULL,
    "old_item" TEXT NOT NULL,
    "new_item" TEXT,
    "old_price_id" TEXT NOT NULL,
    "new_price_id" TEXT,
    "effective_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subscription_id" TEXT NOT NULL,

    CONSTRAINT "ScheduledSubscriptionChange_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ScheduledSubscriptionChange" ADD CONSTRAINT "ScheduledSubscriptionChange_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
