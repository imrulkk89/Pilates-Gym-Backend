-- CreateTable
CREATE TABLE "UserStreak" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "current_streak" INTEGER NOT NULL DEFAULT 0,
    "longest_streak" INTEGER NOT NULL DEFAULT 0,
    "streak_start_date" TIMESTAMP(3),
    "last_attended_week" TIMESTAMP(3),
    "is_at_risk" BOOLEAN NOT NULL DEFAULT false,
    "first_notified_at" TIMESTAMP(3),
    "second_notified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserStreak_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserStreak_user_id_key" ON "UserStreak"("user_id");

-- CreateIndex
CREATE INDEX "UserStreak_is_at_risk_idx" ON "UserStreak"("is_at_risk");

-- CreateIndex
CREATE INDEX "UserStreak_last_attended_week_idx" ON "UserStreak"("last_attended_week");

-- AddForeignKey
ALTER TABLE "UserStreak" ADD CONSTRAINT "UserStreak_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
