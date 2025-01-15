-- AlterTable
ALTER TABLE "ClassType" ADD COLUMN     "class_level_id" TEXT;

-- CreateTable
CREATE TABLE "ClassLevel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "ClassLevel_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ClassType" ADD CONSTRAINT "ClassType_class_level_id_fkey" FOREIGN KEY ("class_level_id") REFERENCES "ClassLevel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
