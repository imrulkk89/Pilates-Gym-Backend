-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_referrer_id_fkey";

-- CreateTable
CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "inviter_id" TEXT NOT NULL,
    "invitee_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invite_inviter_id_key" ON "Invite"("inviter_id");

-- CreateIndex
CREATE UNIQUE INDEX "Invite_invitee_id_key" ON "Invite"("invitee_id");

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
