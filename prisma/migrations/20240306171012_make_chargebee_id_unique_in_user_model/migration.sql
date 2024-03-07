/*
  Warnings:

  - A unique constraint covering the columns `[chargebee_id]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "User_chargebee_id_key" ON "User"("chargebee_id");
