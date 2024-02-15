-- AlterTable
ALTER TABLE "User" ADD COLUMN     "address_line_1" TEXT,
ADD COLUMN     "address_line_2" TEXT,
ADD COLUMN     "birth_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "emergency_name" TEXT,
ADD COLUMN     "emergency_phone" TEXT,
ADD COLUMN     "marketing_email" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "marketing_sms" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "postcode" TEXT,
ADD COLUMN     "state" TEXT,
ADD COLUMN     "town_suburb" TEXT;
