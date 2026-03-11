-- CreateIndex
CREATE INDEX "Booking_user_id_active_idx" ON "Booking"("user_id") WHERE "deleted_at" IS NULL;
