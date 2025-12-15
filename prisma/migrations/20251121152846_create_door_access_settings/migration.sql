-- CreateEnum
CREATE TYPE "AccessControlType" AS ENUM ('BOOKING_CONTROL_ACCESS', 'MEMBERSHIP_ACCESS');

-- CreateTable
CREATE TABLE "DoorAccessSettings" (
    "id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "accessControlType" "AccessControlType" NOT NULL DEFAULT 'BOOKING_CONTROL_ACCESS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorAccessSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DoorAccessSettings_studio_id_key" ON "DoorAccessSettings"("studio_id");

-- CreateIndex
CREATE INDEX "idx_door_access_settings_studio" ON "DoorAccessSettings"("studio_id");

-- AddForeignKey
ALTER TABLE "DoorAccessSettings" 
ADD CONSTRAINT "DoorAccessSettings_studio_id_fkey" 
FOREIGN KEY ("studio_id") 
REFERENCES "HomeStudio"("id") 
ON DELETE CASCADE 
ON UPDATE CASCADE;
