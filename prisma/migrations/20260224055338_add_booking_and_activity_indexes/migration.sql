-- CreateIndex
CREATE INDEX "Activity_type_booking_id_idx" ON "Activity"("type", "booking_id");

-- CreateIndex
CREATE INDEX "Booking_user_id_idx" ON "Booking"("user_id");

-- CreateIndex
CREATE INDEX "Activity_user_id_created_at_idx" ON "Activity"("user_id", "created_at");
