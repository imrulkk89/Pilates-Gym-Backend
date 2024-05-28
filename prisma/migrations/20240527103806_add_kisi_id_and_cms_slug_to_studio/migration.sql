/*
  Warnings:

  - You are about to drop the column `reset_token` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "cms_page_slug" TEXT,
ADD COLUMN     "kisi_group_id" TEXT;
