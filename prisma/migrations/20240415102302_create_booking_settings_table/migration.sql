-- CreateEnum
CREATE TYPE "FillStragety" AS ENUM ('NOTIFY_EVERYONE', 'FILL_AUTOMATICALLY');

-- CreateTable
CREATE TABLE "BookingSettings" (
    "id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "time_table_weeks" INTEGER NOT NULL,
    "cancel_limit" INTEGER NOT NULL,
    "is_late_cancellation_charged" BOOLEAN NOT NULL DEFAULT true,
    "is_no_show_charged" BOOLEAN NOT NULL DEFAULT true,
    "is_wait_list_enabled" BOOLEAN NOT NULL DEFAULT true,
    "wait_list_spaces" INTEGER,
    "fill_strategy" "FillStragety" NOT NULL DEFAULT 'NOTIFY_EVERYONE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BookingSettings_studio_id_key" ON "BookingSettings"("studio_id");

-- AddForeignKey
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
