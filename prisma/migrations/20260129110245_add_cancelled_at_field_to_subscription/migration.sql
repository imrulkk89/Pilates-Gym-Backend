-- DropForeignKey
ALTER TABLE "ClassRating" DROP CONSTRAINT "ClassRating_booking_id_user_id_fkey";

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "cancelled_at" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "ClassRating" ADD CONSTRAINT "ClassRating_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
