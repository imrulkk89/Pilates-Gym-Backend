-- AlterTable
ALTER TABLE "Country" ADD COLUMN     "show_sales_tax" BOOLEAN NOT NULL DEFAULT false;

-- Set show_sales_tax to true for US
UPDATE "Country" SET "show_sales_tax" = true WHERE "country_code" = 'US';
