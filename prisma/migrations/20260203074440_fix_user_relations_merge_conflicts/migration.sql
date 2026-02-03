-- DropForeignKey
ALTER TABLE "ClassRating" DROP CONSTRAINT "ClassRating_booking_id_user_id_fkey";

-- AddForeignKey
ALTER TABLE "ClassRating" ADD CONSTRAINT "ClassRating_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
