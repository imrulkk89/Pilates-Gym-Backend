-- CreateEnum
CREATE TYPE "WaitListStragety" AS ENUM ('FIRST_PERSON', 'FIRST_OFF_PEAK');

-- CreateTable
CREATE TABLE "CapacitySettings" (
    "id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "is_peak_registration_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_off_peak_registration_enabled" BOOLEAN NOT NULL DEFAULT false,
    "peak_member_limit" INTEGER,
    "off_peak_member_limit" INTEGER,
    "wait_list_strategy" "WaitListStragety" NOT NULL DEFAULT 'FIRST_PERSON',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapacitySettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CapacitySettings_studio_id_key" ON "CapacitySettings"("studio_id");

-- AddForeignKey
ALTER TABLE "CapacitySettings" ADD CONSTRAINT "CapacitySettings_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
