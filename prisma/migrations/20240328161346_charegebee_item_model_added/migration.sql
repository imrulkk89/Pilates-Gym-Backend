/*
  Warnings:

  - You are about to drop the column `currency` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `period` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `period_unit` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `price` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `price_id` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `pricing_model` on the `ChargebeeInfo` table. All the data in the column will be lost.
  - You are about to drop the column `tax` on the `ChargebeeInfo` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "ChargebeeInfo" DROP COLUMN "currency",
DROP COLUMN "period",
DROP COLUMN "period_unit",
DROP COLUMN "price",
DROP COLUMN "price_id",
DROP COLUMN "pricing_model",
DROP COLUMN "tax";

-- CreateTable
CREATE TABLE "ChargebeeItem" (
    "id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "price_id" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "pricing_model" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "state_id" TEXT,
    "town_id" TEXT,
    "tax" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "period" INTEGER,
    "period_unit" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChargebeeItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeItem_price_id_key" ON "ChargebeeItem"("price_id");

-- AddForeignKey
ALTER TABLE "ChargebeeItem" ADD CONSTRAINT "ChargebeeItem_item_fkey" FOREIGN KEY ("item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargebeeItem" ADD CONSTRAINT "ChargebeeItem_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargebeeItem" ADD CONSTRAINT "ChargebeeItem_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "State"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargebeeItem" ADD CONSTRAINT "ChargebeeItem_town_id_fkey" FOREIGN KEY ("town_id") REFERENCES "Town"("id") ON DELETE SET NULL ON UPDATE CASCADE;
