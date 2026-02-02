/*
  Warnings:

  - A unique constraint covering the columns `[user_id]` on the table `CancelledSubscriptions` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[subscription_id]` on the table `CancelledSubscriptions` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "CancelledSubscriptions_user_id_key" ON "CancelledSubscriptions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "CancelledSubscriptions_subscription_id_key" ON "CancelledSubscriptions"("subscription_id");
