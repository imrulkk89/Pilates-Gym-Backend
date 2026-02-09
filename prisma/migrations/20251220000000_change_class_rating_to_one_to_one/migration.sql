-- Drop the existing composite unique constraint
DROP INDEX IF EXISTS "ClassRating_booking_id_user_id_key";

-- Drop the composite foreign key constraint
ALTER TABLE "ClassRating" DROP CONSTRAINT IF EXISTS "ClassRating_booking_id_user_id_fkey";

-- Add a new unique constraint on booking_id only (one-to-one relationship)
CREATE UNIQUE INDEX "ClassRating_booking_id_key" ON "ClassRating"("booking_id");

-- Add a simple foreign key from booking_id to Booking(id)
ALTER TABLE "ClassRating" ADD CONSTRAINT "ClassRating_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
