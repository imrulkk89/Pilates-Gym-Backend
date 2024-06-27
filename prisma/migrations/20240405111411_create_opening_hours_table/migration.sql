-- CreateTable
CREATE TABLE "OpeningHours" (
    "id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "info" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpeningHours_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OpeningHours_studio_id_key" ON "OpeningHours"("studio_id");

-- AddForeignKey
ALTER TABLE "OpeningHours" ADD CONSTRAINT "OpeningHours_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
