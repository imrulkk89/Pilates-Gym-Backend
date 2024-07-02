-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "is_automatic" BOOLEAN DEFAULT true,
ADD COLUMN     "is_retry" BOOLEAN DEFAULT false,
ADD COLUMN     "type" TEXT;
