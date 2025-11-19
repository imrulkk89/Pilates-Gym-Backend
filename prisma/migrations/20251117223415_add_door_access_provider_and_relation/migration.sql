-- CreateEnum
DO $$ BEGIN
 CREATE TYPE "DoorAccessProviderType" AS ENUM ('KISI', 'VERKADA');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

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
DO $$ BEGIN
 ALTER TABLE "DoorAccessProvider" ADD CONSTRAINT "DoorAccessProvider_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

-- Insert VERKADA provider for Australia if it exists
INSERT INTO "DoorAccessProvider" (id, country_id, name, config, created_at, updated_at)
SELECT 
    gen_random_uuid(),
    c.id,
    'VERKADA'::"DoorAccessProviderType",
    '{"api_region": "api.au"}'::jsonb,
    NOW(),
    NOW()
FROM "Country" c
WHERE c.name = 'Australia'
  AND NOT EXISTS (
    SELECT 1 FROM "DoorAccessProvider" dap WHERE dap.country_id = c.id
  )
LIMIT 1;


