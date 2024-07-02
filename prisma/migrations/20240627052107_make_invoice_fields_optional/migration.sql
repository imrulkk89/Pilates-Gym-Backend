-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_subscription_id_fkey";

-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "subscription_id" DROP NOT NULL,
ALTER COLUMN "masked_card_number" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("chargebee_id") ON DELETE SET NULL ON UPDATE CASCADE;
