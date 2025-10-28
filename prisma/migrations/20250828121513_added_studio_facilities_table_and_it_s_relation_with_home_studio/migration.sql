-- CreateTable
CREATE TABLE "StudioFacilities" (
    "id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "parking" TEXT,
    "toilets" TEXT,
    "air_condition" BOOLEAN NOT NULL DEFAULT false,
    "storage" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioFacilities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudioFacilities_studio_id_key" ON "StudioFacilities"("studio_id");

-- AddForeignKey
ALTER TABLE "StudioFacilities" ADD CONSTRAINT "StudioFacilities_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
