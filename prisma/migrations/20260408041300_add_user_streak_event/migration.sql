-- CreateEnum
-- streak_value=1 identifies a new start; STREAK_ACTIVE preceded by STREAK_FROZEN identifies a recovery.
CREATE TYPE "UserStreakEventType" AS ENUM ('STREAK_ACTIVE', 'STREAK_FROZEN', 'STREAK_LOST');

-- CreateTable
CREATE TABLE "UserStreakEvent" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "event_type" "UserStreakEventType" NOT NULL,
    "streak_value" INTEGER NOT NULL,
    "week_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserStreakEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserStreakEvent_user_id_idx" ON "UserStreakEvent"("user_id");

-- CreateIndex
CREATE INDEX "UserStreakEvent_event_type_idx" ON "UserStreakEvent"("event_type");

-- AddForeignKey
ALTER TABLE "UserStreakEvent" ADD CONSTRAINT "UserStreakEvent_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
