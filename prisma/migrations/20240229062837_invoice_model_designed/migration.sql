/*
  Warnings:

  - A unique constraint covering the columns `[chargebee_id]` on the table `Subscription` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateTable
CREATE TABLE "Invoice" (
    "id" SERIAL NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "user_email" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "price_ids" TEXT[],
    "sub_total" INTEGER NOT NULL,
    "description" TEXT,
    "masked_card_number" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "date_from" TIMESTAMP(3) NOT NULL,
    "date_to" TIMESTAMP(3) NOT NULL,
    "paid_date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_chargebee_id_key" ON "Subscription"("chargebee_id");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("chargebee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
