-- CreateEnum
CREATE TYPE "ScheduledJobType" AS ENUM ('DEFAULT', 'ANNUAL_SUBS_CREDIT_RENEW');

-- CreateTable
CREATE TABLE "ScheduledJob" (
    "id" TEXT NOT NULL,
    "job_type" "ScheduledJobType" NOT NULL DEFAULT 'DEFAULT',
    "execute_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "meta_data" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledJob_pkey" PRIMARY KEY ("id")
);
