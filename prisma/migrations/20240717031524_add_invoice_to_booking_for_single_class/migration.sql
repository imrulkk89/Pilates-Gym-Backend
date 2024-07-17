-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "invoice_id" TEXT;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "Booking_invoice_id_key" ON "Booking"("invoice_id");
