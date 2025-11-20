-- CreateEnum
CREATE TYPE "DoorAccessProviderType" AS ENUM ('KISI', 'VERKADA');

-- CreateTable
CREATE TABLE IF NOT EXISTS "DoorAccessProvider" (
    "id" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "name" "DoorAccessProviderType" NOT NULL,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorAccessProvider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DoorAccessProvider_country_id_key" ON "DoorAccessProvider"("country_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_door_access_provider" ON "DoorAccessProvider"("name");

-- AddForeignKey
ALTER TABLE "DoorAccessProvider" ADD CONSTRAINT "DoorAccessProvider_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE;
