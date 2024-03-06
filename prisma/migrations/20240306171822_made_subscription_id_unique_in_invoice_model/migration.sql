/*
  Warnings:

  - A unique constraint covering the columns `[subscription_id]` on the table `Invoice` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Invoice_subscription_id_key" ON "Invoice"("subscription_id");
