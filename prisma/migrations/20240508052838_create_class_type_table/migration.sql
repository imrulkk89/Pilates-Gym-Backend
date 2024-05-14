/*
  Warnings:

  - You are about to drop the column `class_type` on the `ClassOffer` table. All the data in the column will be lost.
  - Added the required column `class_type_id` to the `ClassOffer` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "ClassOffer" DROP COLUMN "class_type",
ADD COLUMN     "class_type_id" TEXT NOT NULL;

-- DropEnum
DROP TYPE "ClassOfferType";

-- CreateTable
CREATE TABLE "ClassType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassType_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ClassOffer" ADD CONSTRAINT "ClassOffer_class_type_id_fkey" FOREIGN KEY ("class_type_id") REFERENCES "ClassType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
