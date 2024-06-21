-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_credit_history_id_fkey";

-- AlterTable
ALTER TABLE "Booking" ALTER COLUMN "credit_history_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_credit_history_id_fkey" FOREIGN KEY ("credit_history_id") REFERENCES "CreditHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
