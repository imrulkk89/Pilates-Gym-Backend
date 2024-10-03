/*
  Warnings:

  - You are about to drop the column `expo_tokens` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "User" DROP COLUMN "expo_tokens",
ADD COLUMN     "tokens" JSONB;
