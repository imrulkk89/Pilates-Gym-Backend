-- CreateIndex
CREATE INDEX "Activity_type_booking_id_idx" ON "Activity"("type", "booking_id");

-- CreateIndex
CREATE INDEX "Booking_user_id_idx" ON "Booking"("user_id");
