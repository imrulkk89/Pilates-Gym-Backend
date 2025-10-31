/*
  Warnings:

  - A unique constraint covering the columns `[inviter_id,invitee_id]` on the table `Invite` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "InviteFlowType" AS ENUM ('pronto', 'class');

-- AlterTable
ALTER TABLE "Invite" ADD COLUMN     "invite_flow_type" "InviteFlowType";

-- CreateIndex
CREATE UNIQUE INDEX "Invite_inviter_id_invitee_id_key" ON "Invite"("inviter_id", "invitee_id");
