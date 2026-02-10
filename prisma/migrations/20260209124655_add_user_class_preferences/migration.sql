-- CreateTable
CREATE TABLE "UserClassPreferences" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "preferred_days" "WeekDay"[],
    "ideal_time_start" TEXT,
    "ideal_time_end" TEXT,
    "preferences" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserClassPreferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserClassPreferences_user_id_key" ON "UserClassPreferences"("user_id");

-- AddForeignKey
ALTER TABLE "UserClassPreferences" ADD CONSTRAINT "UserClassPreferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
