/*
  Warnings:

  - A unique constraint covering the columns `[inviter_booking_id,invitee_booking_id]` on the table `ClassInvite` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "ClassInvite_inviter_booking_id_invitee_booking_id_key" ON "ClassInvite"("inviter_booking_id", "invitee_booking_id");
