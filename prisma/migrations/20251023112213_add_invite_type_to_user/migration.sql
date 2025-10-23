-- CreateEnum
CREATE TYPE "InviteType" AS ENUM ('pronto', 'class');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "invite_type" "InviteType";
