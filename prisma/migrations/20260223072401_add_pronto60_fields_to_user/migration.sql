-- AlterTable
ALTER TABLE "User" ADD COLUMN     "is_pronto_60_member" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preferences" JSONB;
