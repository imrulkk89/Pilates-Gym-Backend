-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "meta_data" JSONB,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'active';
