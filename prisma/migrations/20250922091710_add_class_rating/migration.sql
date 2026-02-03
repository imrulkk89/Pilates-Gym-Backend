/*
  Warnings:

  - A unique constraint covering the columns `[id,user_id]` on the table `Booking` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateTable
CREATE TABLE "ClassRating" (
    "id" TEXT NOT NULL,
    "class_content_rating" SMALLINT NOT NULL,
    "studio_experience_rating" SMALLINT NOT NULL,
    "comment" VARCHAR(1000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "booking_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "ClassRating_pkey" PRIMARY KEY ("id")
);

-- Add CHECK constraints for rating columns
ALTER TABLE "ClassRating"
  ADD CONSTRAINT "class_content_rating_between_1_and_5"
    CHECK ("class_content_rating" BETWEEN 1 AND 5);

ALTER TABLE "ClassRating"
  ADD CONSTRAINT "studio_experience_rating_between_1_and_5"
    CHECK ("studio_experience_rating" BETWEEN 1 AND 5);

-- CreateIndex
CREATE INDEX "ClassRating_created_at_idx" ON "ClassRating"("created_at");

-- CreateIndex
CREATE INDEX "ClassRating_user_id_created_at_idx" ON "ClassRating"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ClassRating_booking_id_user_id_key" ON "ClassRating"("booking_id", "user_id");

-- CreateIndex
CREATE INDEX "Booking_studio_id_created_at_idx" ON "Booking"("studio_id", "created_at");

-- CreateIndex
CREATE INDEX "Booking_class_id_idx" ON "Booking"("class_id");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_id_user_id_key" ON "Booking"("id", "user_id");

-- CreateIndex
CREATE INDEX "ClassInstance_class_type_id_idx" ON "ClassInstance"("class_type_id");

-- AddForeignKey
ALTER TABLE "ClassRating" ADD CONSTRAINT "ClassRating_booking_id_user_id_fkey" FOREIGN KEY ("booking_id", "user_id") REFERENCES "Booking"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassRating" ADD CONSTRAINT "ClassRating_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
