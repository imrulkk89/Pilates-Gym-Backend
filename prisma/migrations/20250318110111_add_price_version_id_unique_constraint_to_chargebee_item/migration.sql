/*
  Warnings:

  - A unique constraint covering the columns `[price_id,price]` on the table `ChargebeeItem` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeItem_price_id_price_key" ON "ChargebeeItem"("price_id", "price");
