/*
  Warnings:

  - You are about to drop the column `class_offer_id` on the `Booking` table. All the data in the column will be lost.
  - You are about to drop the `ClassOffer` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `class_id` to the `Booking` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_class_offer_id_fkey";

-- DropForeignKey
ALTER TABLE "ClassOffer" DROP CONSTRAINT "ClassOffer_class_type_id_fkey";

-- DropForeignKey
ALTER TABLE "ClassOffer" DROP CONSTRAINT "ClassOffer_schedule_id_fkey";

-- AlterTable
ALTER TABLE "Booking" DROP COLUMN "class_offer_id",
ADD COLUMN     "class_id" TEXT NOT NULL;

-- DropTable
DROP TABLE "ClassOffer";

-- CreateTable
CREATE TABLE "ClassTemplate" (
    "id" TEXT NOT NULL,
    "class_type_id" TEXT NOT NULL,
    "schedule_id" TEXT NOT NULL,
    "week_day" "WeekDay" NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "is_peak_class" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassInstance" (
    "id" TEXT NOT NULL,
    "class_template_id" TEXT NOT NULL,
    "class_type_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "class_size" INTEGER NOT NULL,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassInstance_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ClassTemplate" ADD CONSTRAINT "ClassTemplate_class_type_id_fkey" FOREIGN KEY ("class_type_id") REFERENCES "ClassType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTemplate" ADD CONSTRAINT "ClassTemplate_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "Schedule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassInstance" ADD CONSTRAINT "ClassInstance_class_template_id_fkey" FOREIGN KEY ("class_template_id") REFERENCES "ClassTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassInstance" ADD CONSTRAINT "ClassInstance_class_type_id_fkey" FOREIGN KEY ("class_type_id") REFERENCES "ClassType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "ClassInstance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
