-- Drop the composite foreign key constraint
ALTER TABLE "ClassRating" DROP CONSTRAINT IF EXISTS "ClassRating_booking_id_user_id_fkey";

-- Drop the redundant composite unique index on Booking
-- This index is redundant because Booking.id is already unique (primary key)
DROP INDEX IF EXISTS "Booking_id_user_id_key";

-- Add a simple foreign key from ClassRating.booking_id to Booking.id
-- This maintains referential integrity without the redundant composite constraint
ALTER TABLE "ClassRating" 
  ADD CONSTRAINT "ClassRating_booking_id_fkey" 
  FOREIGN KEY ("booking_id") 
  REFERENCES "Booking"("id") 
  ON DELETE CASCADE 
  ON UPDATE CASCADE;
