-- CreateEnum
CREATE TYPE "CreditType" AS ENUM ('REGULAR', 'NONEXPIRING', 'PURCHASED');

-- AlterTable
ALTER TABLE "CreditHistory" ADD COLUMN     "credit_type" "CreditType" NOT NULL DEFAULT 'REGULAR';
