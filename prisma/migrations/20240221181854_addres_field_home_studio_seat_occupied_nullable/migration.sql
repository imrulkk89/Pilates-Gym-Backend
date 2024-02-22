-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "address" TEXT,
ALTER COLUMN "seat" DROP NOT NULL,
ALTER COLUMN "occupied" DROP NOT NULL;
