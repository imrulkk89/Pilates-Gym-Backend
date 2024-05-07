/*
  Warnings:

  - A unique constraint covering the columns `[credit_history_id]` on the table `Booking` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `credit_history_id` to the `Booking` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updated_at` to the `Booking` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "credit_history_id" TEXT NOT NULL,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL;

-- CreateTable
CREATE TABLE "CreditHistory" (
    "id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreditHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_credit_history_id_key" ON "Booking"("credit_history_id");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_credit_history_id_fkey" FOREIGN KEY ("credit_history_id") REFERENCES "CreditHistory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
