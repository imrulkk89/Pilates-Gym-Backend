-- CreateEnum
CREATE TYPE "InviteType" AS ENUM ('pronto', 'class');

-- AlterTable: Add invite_type column
ALTER TABLE "Invite" ADD COLUMN "invite_type" "InviteType" NOT NULL DEFAULT 'pronto';

-- AlterTable: Add composite unique constraint
ALTER TABLE "Invite"
  ADD CONSTRAINT "Invite_inviter_id_invitee_id_key"
  UNIQUE ("inviter_id", "invitee_id");