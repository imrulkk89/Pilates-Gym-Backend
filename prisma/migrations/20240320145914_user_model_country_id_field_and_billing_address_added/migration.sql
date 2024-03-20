-- AlterTable
ALTER TABLE "User" ADD COLUMN     "billing_address" JSONB,
ADD COLUMN     "country_id" TEXT;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE SET NULL ON UPDATE CASCADE;
