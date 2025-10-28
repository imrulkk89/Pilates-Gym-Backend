-- CreateEnum
CREATE TYPE "InviteType" AS ENUM ('pronto', 'class');

-- AlterTable: Add invite_type column
ALTER TABLE "Invite" ADD COLUMN "invite_type" "InviteType" NOT NULL DEFAULT 'pronto';
