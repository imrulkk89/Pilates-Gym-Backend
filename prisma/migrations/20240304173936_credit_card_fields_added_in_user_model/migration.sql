-- AlterTable
ALTER TABLE "User" ADD COLUMN     "card_exp_month" INTEGER,
ADD COLUMN     "card_exp_year" INTEGER,
ADD COLUMN     "card_type" TEXT,
ADD COLUMN     "masked_card_number" TEXT;
