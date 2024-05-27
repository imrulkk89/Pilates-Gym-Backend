/*
  Warnings:

  - A unique constraint covering the columns `[kisi_id]` on the table `User` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `kisi_id` to the `User` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "kisi_id" INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_kisi_id_key" ON "User"("kisi_id");
