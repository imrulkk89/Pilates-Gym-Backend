-- CreateIndex
CREATE INDEX "idx_activity_user_type_booking_id" ON "Activity"("user_id", "type", "booking_id");
