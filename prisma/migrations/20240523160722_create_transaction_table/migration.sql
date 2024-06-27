-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "paid_date" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "invoice_no" TEXT NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount_due" INTEGER NOT NULL DEFAULT 0,
    "due_date" TIMESTAMP(3) NOT NULL,
    "retry_date" TIMESTAMP(3),
    "next_retry_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_chargebee_id_key" ON "Transaction"("chargebee_id");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_invoice_no_fkey" FOREIGN KEY ("invoice_no") REFERENCES "Invoice"("chargebee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
