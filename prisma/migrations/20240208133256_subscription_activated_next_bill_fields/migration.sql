-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "activated_date" TIMESTAMP(3),
ADD COLUMN     "next_billing_date" TIMESTAMP(3);
