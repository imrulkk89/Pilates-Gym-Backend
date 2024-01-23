/*
  Warnings:

  - A unique constraint covering the columns `[chargebee_id]` on the table `ChargebeeInfo` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "ChargebeeInfo" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "description" DROP NOT NULL,
ALTER COLUMN "period" DROP NOT NULL,
ALTER COLUMN "period_unit" DROP NOT NULL;

-- AlterTable
ALTER TABLE "HomeStudio" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeInfo_chargebee_id_key" ON "ChargebeeInfo"("chargebee_id");
