-- AlterTable
ALTER TABLE "ChargebeeItem" ADD COLUMN     "entitlements" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "all_access" TEXT;
