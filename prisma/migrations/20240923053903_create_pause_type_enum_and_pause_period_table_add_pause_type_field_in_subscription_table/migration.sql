-- CreateEnum
CREATE TYPE "PauseType" AS ENUM ('INSTANT', 'SCHEDULED');

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pause_type" "PauseType";

-- CreateTable
CREATE TABLE "PausePeriod" (
    "id" TEXT NOT NULL,
    "pause_type" "PauseType" NOT NULL DEFAULT 'INSTANT',
    "subscription_id" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PausePeriod_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "PausePeriod" ADD CONSTRAINT "PausePeriod_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
