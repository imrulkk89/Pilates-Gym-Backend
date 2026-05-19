-- AlterEnum
ALTER TYPE "ScheduledJobType" ADD VALUE 'POST_CLASS_CELEBRATION';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "meta_data" JSONB;
