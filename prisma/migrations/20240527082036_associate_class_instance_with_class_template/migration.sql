/*
  Warnings:

  - Added the required column `class_template_id` to the `ClassInstance` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "ClassInstance" ADD COLUMN     "class_template_id" TEXT NOT NULL;

-- AddForeignKey
ALTER TABLE "ClassInstance" ADD CONSTRAINT "ClassInstance_class_template_id_fkey" FOREIGN KEY ("class_template_id") REFERENCES "ClassTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
