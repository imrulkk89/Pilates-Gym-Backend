-- CreateTable
CREATE TABLE "ClassInvite" (
    "id" TEXT NOT NULL,
    "inviter_user_id" TEXT NOT NULL,
    "invitee_user_id" TEXT NOT NULL,
    "inviter_booking_id" TEXT NOT NULL,
    "invitee_booking_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_class_invite_inviter_user" ON "ClassInvite"("inviter_user_id");

-- CreateIndex
CREATE INDEX "idx_class_invite_invitee_user" ON "ClassInvite"("invitee_user_id");

-- CreateIndex
CREATE INDEX "idx_class_invite_inviter_booking" ON "ClassInvite"("inviter_booking_id");

-- CreateIndex
CREATE INDEX "idx_class_invite_invitee_booking" ON "ClassInvite"("invitee_booking_id");

-- AddForeignKey
ALTER TABLE "ClassInvite" ADD CONSTRAINT "ClassInvite_inviter_booking_id_fkey" FOREIGN KEY ("inviter_booking_id") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassInvite" ADD CONSTRAINT "ClassInvite_invitee_booking_id_fkey" FOREIGN KEY ("invitee_booking_id") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassInvite" ADD CONSTRAINT "ClassInvite_inviter_user_id_fkey" FOREIGN KEY ("inviter_user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassInvite" ADD CONSTRAINT "ClassInvite_invitee_user_id_fkey" FOREIGN KEY ("invitee_user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
