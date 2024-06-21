-- DropForeignKey
ALTER TABLE "ClassInstance" DROP CONSTRAINT "ClassInstance_class_type_id_fkey";

-- AlterTable
ALTER TABLE "ClassInstance" ALTER COLUMN "class_type_id" DROP NOT NULL,
ALTER COLUMN "start_time" DROP NOT NULL,
ALTER COLUMN "end_time" DROP NOT NULL,
ALTER COLUMN "class_size" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "ClassInstance" ADD CONSTRAINT "ClassInstance_class_type_id_fkey" FOREIGN KEY ("class_type_id") REFERENCES "ClassType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
